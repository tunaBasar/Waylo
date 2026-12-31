package com.waylo.authservice.service;

import com.waylo.authservice.domain.BusinessType;
import com.waylo.authservice.domain.LegalType;
import com.waylo.authservice.domain.Organization;
import com.waylo.authservice.domain.OrganizationStatus;
import com.waylo.authservice.dto.UpdateOrganizationApplicationRequest;
import com.waylo.authservice.domain.OrganizationMembership;
import com.waylo.authservice.domain.Role;
import com.waylo.authservice.domain.RoleAssignment;
import com.waylo.authservice.domain.ScopeType;
import com.waylo.authservice.domain.User;
import com.waylo.authservice.dto.CreateOrganizationRequest;
import com.waylo.authservice.dto.MembershipResponse;
import com.waylo.authservice.dto.OrganizationResponse;
import com.waylo.authservice.dto.RoleGrantResponse;
import com.waylo.authservice.repository.OrganizationMembershipRepository;
import com.waylo.authservice.repository.OrganizationRepository;
import com.waylo.authservice.repository.RoleAssignmentRepository;
import com.waylo.authservice.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class OrganizationService {

    private static final Logger log = LoggerFactory.getLogger(OrganizationService.class);

    private final UserRepository userRepository;
    private final OrganizationRepository organizationRepository;
    private final OrganizationMembershipRepository membershipRepository;
    private final RoleAssignmentRepository roleAssignmentRepository;

    public OrganizationService(UserRepository userRepository,
                               OrganizationRepository organizationRepository,
                               OrganizationMembershipRepository membershipRepository,
                               RoleAssignmentRepository roleAssignmentRepository) {
        this.userRepository = userRepository;
        this.organizationRepository = organizationRepository;
        this.membershipRepository = membershipRepository;
        this.roleAssignmentRepository = roleAssignmentRepository;
    }

    @Transactional
    public OrganizationResponse createOrganization(UUID userId, CreateOrganizationRequest req) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

        long count = membershipRepository.countOwnedOrganizations(userId);
        if (count >= 5) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Organization limit reached");
        }

        if ((req.businessType() == com.waylo.authservice.domain.BusinessType.BUS
                || req.businessType() == com.waylo.authservice.domain.BusinessType.TRAVEL_AGENCY)
                && req.legalType() != com.waylo.authservice.domain.LegalType.COMPANY) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, companyOnly(req.businessType()));
        }
        Organization organization = new Organization(req.name().trim(), req.businessType(), req.legalType());
        organization.setContact(trimOrNull(req.contactName()), trimOrNull(req.contactTitle()), trimOrNull(req.contactPhone()));
        organization = organizationRepository.saveAndFlush(organization);

        OrganizationMembership membership = new OrganizationMembership(user, organization);
        membership = membershipRepository.save(membership);

        RoleAssignment assignment = new RoleAssignment(membership,
                Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, organization.getId());
        roleAssignmentRepository.save(assignment);

        log.info("Organization {} created for user {} as ORGANIZATION_OWNER",
                organization.getId(), user.getId());

        return OrganizationResponse.from(organization);
    }

    @Transactional
    public OrganizationResponse updateApplication(UUID userId, UUID organizationId, UpdateOrganizationApplicationRequest req) {
        Organization org = requireOwnedOrganization(userId, organizationId);
        if (org.getStatus() != OrganizationStatus.PENDING || org.getSubmittedAt() != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "APPLICATION_LOCKED");
        }
        if ((org.getBusinessType() == BusinessType.BUS || org.getBusinessType() == BusinessType.TRAVEL_AGENCY)
                && req.legalType() != LegalType.COMPANY) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, companyOnly(org.getBusinessType()));
        }
        org.setName(req.name());
        org.setLegalType(req.legalType());
        org.setContact(req.contactName().trim(), req.contactTitle().trim(), req.contactPhone().trim());
        return OrganizationResponse.from(organizationRepository.save(org));
    }

    @Transactional
    public OrganizationResponse submitApplication(UUID userId, UUID organizationId) {
        Organization org = requireOwnedOrganization(userId, organizationId);
        if (org.getStatus() != OrganizationStatus.PENDING) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ORGANIZATION_NOT_PENDING");
        }
        if (isBlank(org.getContactName()) || isBlank(org.getContactTitle()) || isBlank(org.getContactPhone())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "APPLICATION_INCOMPLETE");
        }
        if (org.getSubmittedAt() == null) {
            org.setSubmittedAt(Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS));
            org = organizationRepository.save(org);
        }
        return OrganizationResponse.from(org);
    }

    private Organization requireOwnedOrganization(UUID userId, UUID organizationId) {
        Organization org = organizationRepository.findById(organizationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Organization not found"));
        OrganizationMembership membership = membershipRepository.findByUserIdAndOrganizationId(userId, organizationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "Not a member of this organization"));
        if (!roleAssignmentRepository.existsByMembershipIdAndRoleAndScopeTypeAndScopeId(
                membership.getId(), Role.ORGANIZATION_OWNER, ScopeType.ORGANIZATION, organizationId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Organization owner required");
        }
        return org;
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private static String trimOrNull(String s) {
        return s == null ? null : s.trim();
    }

    @Transactional(readOnly = true)
    public List<MembershipResponse> listMemberships(UUID userId) {
        List<OrganizationMembership> memberships = membershipRepository.findByUserId(userId);

        return memberships.stream().map(membership -> {
            Organization org = membership.getOrganization();
            List<RoleAssignment> assignments = roleAssignmentRepository.findByMembershipId(membership.getId());

            List<RoleGrantResponse> roles = assignments.stream()
                    .map(a -> new RoleGrantResponse(a.getRole(), a.getScopeType(), a.getScopeId()))
                    .toList();

            return new MembershipResponse(membership.getId(),
                    org.getId(), org.getName(), org.getStatus(),
                    org.getBusinessType(), org.getLegalType(),
                    membership.getStatus(), roles,
                    org.getContactName(), org.getContactTitle(), org.getContactPhone(), org.getSubmittedAt(),
                    org.getStatusReason());
        }).toList();
    }

    private static String companyOnly(BusinessType type) {
        return type == BusinessType.TRAVEL_AGENCY ? "Travel agencies must be companies" : "Bus partners must be companies";
    }
}
