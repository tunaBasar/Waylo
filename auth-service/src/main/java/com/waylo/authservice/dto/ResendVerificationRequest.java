package com.waylo.authservice.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

/** D72: asks for a new verification code. */
public record ResendVerificationRequest(
        @NotBlank @Email String email
) {}
