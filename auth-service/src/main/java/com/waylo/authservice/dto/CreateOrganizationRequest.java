package com.waylo.authservice.dto;

import com.waylo.authservice.domain.BusinessType;
import com.waylo.authservice.domain.LegalType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record CreateOrganizationRequest(
        @NotBlank
        @Size(max = 255)
        String name,
        @NotNull
        BusinessType businessType,
        @NotNull
        LegalType legalType,
        @Size(min = 1, max = 120)
        String contactName,
        @Size(min = 1, max = 80)
        String contactTitle,
        @Pattern(regexp = "^\\+?[0-9 ()-]{10,20}$")
        String contactPhone
) {
    public CreateOrganizationRequest(String name, BusinessType businessType, LegalType legalType) {
        this(name, businessType, legalType, null, null, null);
    }
}
