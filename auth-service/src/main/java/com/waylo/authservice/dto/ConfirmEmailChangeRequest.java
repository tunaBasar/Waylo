package com.waylo.authservice.dto;

import jakarta.validation.constraints.NotBlank;

/** D72: confirms an e-mail change with the code sent to the new address. */
public record ConfirmEmailChangeRequest(
        @NotBlank(message = "Kod gerekli") String code
) {}
