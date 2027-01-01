package com.waylo.authservice.service;

import com.waylo.authservice.domain.Organization;
import com.waylo.authservice.domain.OrganizationStatus;
import com.waylo.authservice.domain.RoleAssignment;
import com.waylo.authservice.domain.User;
import com.waylo.authservice.dto.OrganizationResponse;
import com.waylo.authservice.repository.OrganizationRepository;
import com.waylo.authservice.repository.RoleAssignmentRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class AdminOrganizationService {

    private static final Logger log = LoggerFactory.getLogger(AdminOrganizationService.class);

    static final int MAX_PAGE_SIZE = 100;

    private final OrganizationRepository organizationRepository;
    private final RoleAssignmentRepository roleAssignmentRepository;
    private final com.waylo.authservice.event.OutboxWriter outbox;

    public AdminOrganizationService(OrganizationRepository organizationRepository,
                                    RoleAssignmentRepository roleAssignmentRepository,
                                    com.waylo.authservice.event.OutboxWriter outbox) {
        this.outbox = outbox;
        this.organizationRepository = organizationRepository;
        this.roleAssignmentRepository = roleAssignmentRepository;
    }

    /**
     * status absent or PENDING -> submitted PENDING applications (drafts are not waiting work, contract 5.2),
     * DRAFT -> PENDING organizations without a sent application, ALL -> every status except ARCHIVED (archive only
     * under status=ARCHIVED). Each row carries the first owner's name and e-mail (5.8).
     */
    @Transactional(readOnly = true)
    public Page<OrganizationResponse> list(String statusParam, int page, int size) {
        Pageable pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), MAX_PAGE_SIZE),
                Sort.by(Sort.Direction.DESC, "createdAt").and(Sort.by("id")));
        String s = statusParam == null || statusParam.isBlank() ? "PENDING" : statusParam.trim().toUpperCase();
        Page<Organization> result = switch (s) {
            case "ALL" -> organizationRepository.findByStatusNot(OrganizationStatus.ARCHIVED, pageable);
            case "PENDING" -> organizationRepository.findByStatusAndSubmittedAtIsNotNull(OrganizationStatus.PENDING, pageable);
            case "DRAFT" -> organizationRepository.findByStatusAndSubmittedAtIsNull(OrganizationStatus.PENDING, pageable);
            default -> organizationRepository.findByStatus(OrganizationStatus.valueOf(s), pageable);
        };
        Map<UUID, User> owners = owners(result.getContent());
        return result.map(o -> {
            User u = owners.get(o.getId());
            return OrganizationResponse.withOwner(o, u == null ? null : u.getFullName(), u == null ? null : u.getEmail());
        });
    }

    private Map<UUID, User> owners(List<Organization> orgs) {
        Map<UUID, User> byOrg = new HashMap<>();
        if (orgs.isEmpty()) return byOrg;
        List<UUID> ids = orgs.stream().map(Organization::getId).toList();
        for (RoleAssignment r : roleAssignmentRepository.findOwnersOf(ids)) {
            byOrg.putIfAbsent(r.getOrganizationId(), r.getMembership().getUser());
        }
        return byOrg;
    }

    @Transactional
    public void approve(UUID organizationId, UUID adminId) {
        Organization org = find(organizationId);

        if (org.getStatus() != OrganizationStatus.PENDING) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Organization is not pending");
        }

        org.setStatus(OrganizationStatus.ACTIVE);
        org.recordDecision(null, adminId, now());
        organizationRepository.save(org);
        com.waylo.authservice.event.PartnerDecisionEvent.write(outbox, organizationId, org.getName(), "APPROVED", null,
                org.getBusinessType() == null ? null : org.getBusinessType().name());
        log.info("Organization {} approved by admin {}", organizationId, adminId);
    }

    /**
     * Returns a submitted application to the applicant (contract 5.2): the status stays PENDING, submitted_at is
     * cleared so the applicant can correct and send it again, and the reason is kept for the applicant.
     */
    @Transactional
    public OrganizationResponse returnApplication(UUID organizationId, UUID adminId, String reason) {
        String cleaned = requireReason(reason);
        Organization org = find(organizationId);
        if (org.getStatus() != OrganizationStatus.PENDING || org.getSubmittedAt() == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Application is not waiting for review");
        }
        org.setSubmittedAt(null);
        org.recordDecision(cleaned, adminId, now());
        Organization saved = organizationRepository.save(org);
        com.waylo.authservice.event.PartnerDecisionEvent.write(outbox, organizationId, org.getName(), "RETURNED", cleaned);
        log.info("Organization {} application returned by admin {}", organizationId, adminId);
        return OrganizationResponse.from(saved);
    }

    @Transactional
    public void suspend(UUID organizationId, UUID adminId, String reason) {
        Organization org = find(organizationId);

        if (org.getStatus() != OrganizationStatus.ACTIVE && org.getStatus() != OrganizationStatus.PENDING) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Organization is not active or pending");
        }

        org.setStatus(OrganizationStatus.SUSPENDED);
        org.recordDecision(reason == null ? null : reason.trim(), adminId, now());
        organizationRepository.save(org);
        com.waylo.authservice.event.PartnerDecisionEvent.write(outbox, organizationId, org.getName(), "SUSPENDED", reason == null ? null : reason.trim());
        log.info("Organization {} suspended by admin {}", organizationId, adminId);
    }

    /**
     * ORG-SUSPEND: operations lifts a suspension (SUSPENDED -> ACTIVE). Offers come back by themselves: every service reads
     * the status from /internal/organizations (cached at most a minute). No partner e-mail here (no decision event value).
     */
    @Transactional
    public void reinstate(UUID organizationId, UUID adminId, String reason) {
        Organization org = find(organizationId);
        if (org.getStatus() != OrganizationStatus.SUSPENDED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Organization is not suspended");
        }
        org.setStatus(OrganizationStatus.ACTIVE);
        org.recordDecision(reason == null ? null : reason.trim(), adminId, now());
        organizationRepository.save(org);
        log.info("Organization {} reinstated by admin {}", organizationId, adminId);
    }

    private Organization find(UUID organizationId) {
        return organizationRepository.findById(organizationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Organization not found"));
    }

    static String requireReason(String reason) {
        String cleaned = reason == null ? "" : reason.trim();
        if (cleaned.length() < 3 || cleaned.length() > 500) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "reason must be 3 to 500 characters");
        }
        return cleaned;
    }

    private static Instant now() {
        return Instant.now().truncatedTo(ChronoUnit.MICROS);
    }
}
