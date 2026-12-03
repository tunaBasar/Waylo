package com.waylo.authservice.dto;

import com.waylo.authservice.domain.LegalType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record UpdateOrganizationApplicationRequest(
        @NotBlank
        @Size(max = 255)
        String name,
        @NotNull
        LegalType legalType,
        @NotBlank
        @Size(max = 120)
        String contactName,
        @NotBlank
        @Size(max = 80)
        String contactTitle,
        @NotBlank
        @Pattern(regexp = "^\\+?[0-9 ()-]{10,20}$")
        String contactPhone
) {
}
