package com.waylo.authservice.dto;

import com.waylo.authservice.domain.BusinessType;
import com.waylo.authservice.domain.LegalType;
import com.waylo.authservice.domain.Organization;
import com.waylo.authservice.domain.OrganizationStatus;

import java.time.Instant;
import java.util.UUID;

/**
 * statusReason, statusChangedBy and statusChangedAt describe the last admin decision (PERSONA-FIXES-CONTRACT 5.2, 5.7).
 * ownerName and ownerEmail are filled only in the admin list (5.8), null elsewhere.
 */
public record OrganizationResponse(
        UUID id,
        String name,
        OrganizationStatus status,
        BusinessType businessType,
        LegalType legalType,
        String contactName,
        String contactTitle,
        String contactPhone,
        Instant submittedAt,
        Instant createdAt,
        String statusReason,
        UUID statusChangedBy,
        Instant statusChangedAt,
        String ownerName,
        String ownerEmail
) {
    public static OrganizationResponse from(Organization org) {
        return withOwner(org, null, null);
    }

    public static OrganizationResponse withOwner(Organization org, String ownerName, String ownerEmail) {
        return new OrganizationResponse(org.getId(), org.getName(), org.getStatus(),
                org.getBusinessType(), org.getLegalType(), org.getContactName(),
                org.getContactTitle(), org.getContactPhone(), org.getSubmittedAt(), org.getCreatedAt(),
                org.getStatusReason(), org.getStatusChangedBy(), org.getStatusChangedAt(), ownerName, ownerEmail);
    }
}
