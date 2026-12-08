package com.waylo.authservice.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

/** D72: e-mail verification with the 6-digit code. rememberMe as in login (D73). */
public record VerifyEmailRequest(
        @NotBlank(message = "E-posta gerekli") @Email String email,
        @NotBlank(message = "Kod gerekli") String code,
        Boolean rememberMe
) {
    public boolean rememberMeOrDefault() {
        return Boolean.TRUE.equals(rememberMe);
    }
}
