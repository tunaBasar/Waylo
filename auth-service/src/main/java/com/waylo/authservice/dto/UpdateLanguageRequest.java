package com.waylo.authservice.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/** PUT /api/me/language: the account's own choice, "tr" or "en". */
public record UpdateLanguageRequest(
        @NotBlank(message = "Dil gerekli") @Pattern(regexp = "^(tr|en)$", message = "Dil tr veya en olmalı") String language
) {}
