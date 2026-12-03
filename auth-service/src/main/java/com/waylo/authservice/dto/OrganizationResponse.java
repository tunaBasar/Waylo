package com.waylo.authservice.dto;

import com.waylo.authservice.domain.BusinessType;
import com.waylo.authservice.domain.LegalType;
import com.waylo.authservice.domain.Organization;
import com.waylo.authservice.domain.OrganizationStatus;

import java.time.Instant;
import java.util.UUID;

public record OrganizationResponse(
        UUID id,
        String name,
        OrganizationStatus status,
        BusinessType businessType,
        LegalType legalType,
        String contactName,
        String contactTitle,
        String contactPhone,
        Instant submittedAt
) {
    public static OrganizationResponse from(Organization org) {
        return new OrganizationResponse(org.getId(), org.getName(), org.getStatus(),
                org.getBusinessType(), org.getLegalType(), org.getContactName(),
                org.getContactTitle(), org.getContactPhone(), org.getSubmittedAt());
    }
}
