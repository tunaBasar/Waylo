package com.waylo.authservice.controller;

import com.waylo.authservice.domain.BusinessType;
import com.waylo.authservice.domain.LegalType;
import com.waylo.authservice.domain.Organization;
import com.waylo.authservice.domain.OrganizationStatus;
import com.waylo.authservice.repository.OrganizationRepository;
import com.waylo.authservice.repository.RoleAssignmentRepository;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

/**
 * Internal endpoint for domain services to build a public-projection filter
 * (e.g. hotel-service hiding hotels of a PENDING/SUSPENDED organization from
 * unauthenticated browse/search). NOT routed by the API gateway; protected by
 * service-auth-common ServiceAuthFilter (X-Service-Token), same as /internal/access.
 */
@RestController
@RequestMapping("/internal/organizations")
public class InternalOrganizationController {

    private final OrganizationRepository organizationRepository;

    private final RoleAssignmentRepository roleAssignmentRepository;

    public InternalOrganizationController(OrganizationRepository organizationRepository,
                                          RoleAssignmentRepository roleAssignmentRepository) {
        this.organizationRepository = organizationRepository;
        this.roleAssignmentRepository = roleAssignmentRepository;
    }

    /** IDs of organizations currently in ACTIVE status. Plain list, no ApiResponse wrapper (matches /internal/access style). */
    @GetMapping("/active-ids")
    public List<UUID> activeIds() {
        return organizationRepository.findByStatus(OrganizationStatus.ACTIVE).stream()
                .map(Organization::getId)
                .toList();
    }

    /**
     * Public projections of up to 500 organizations in one call (hog 01.01.2027: the admin document lists asked one
     * organization per request). Unknown ids are left out.
     */
    @GetMapping(params = "ids")
    public List<InternalOrganizationDetail> getOrganizations(@RequestParam("ids") List<UUID> ids) {
        if (ids.size() > 500) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "At most 500 ids");
        return organizationRepository.findAllById(ids).stream()
                .map(org -> new InternalOrganizationDetail(org.getId(), org.getName(), org.getStatus(), org.getBusinessType(), org.getLegalType()))
                .toList();
    }

    /**
     * Return a public-facing projection of one organization by ID.
     * Protected by service-auth-common ServiceAuthFilter (X-Service-Token).
     */
    @GetMapping("/{id}")
    public InternalOrganizationDetail getOrganization(@PathVariable UUID id) {
        Organization org = organizationRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Organization not found"));
        return new InternalOrganizationDetail(org.getId(), org.getName(), org.getStatus(),
                org.getBusinessType(), org.getLegalType());
    }

    /**
     * E-mails of ACTIVE ORGANIZATION_OWNER / HOTEL_OWNER members, for partner notifications. With includeManagers=true
     * ACTIVE HOTEL_MANAGER members are added (support case mails only; booking mails keep the default). Service-token only (/internal).
     */
    @GetMapping("/{id}/contacts")
    public OrganizationContacts contacts(@PathVariable UUID id,
                                         @RequestParam(name = "includeManagers", defaultValue = "false") boolean includeManagers) {
        return new OrganizationContacts(includeManagers
                ? roleAssignmentRepository.findOwnerAndManagerEmails(id)
                : roleAssignmentRepository.findOwnerEmails(id));
    }

    record OrganizationContacts(List<String> emails) {}

    /** Public-facing organization detail for internal callers. */
    record InternalOrganizationDetail(
            UUID id,
            String name,
            OrganizationStatus status,
            BusinessType businessType,
            LegalType legalType
    ) {}
}
