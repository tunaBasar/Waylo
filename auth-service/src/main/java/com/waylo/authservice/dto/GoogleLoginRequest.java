package com.waylo.authservice.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** POST /api/auth/google. rememberMe works as in the password login (D73). */
public record GoogleLoginRequest(
        @NotBlank(message = "Google belirteci gerekli") @Size(max = 8192) String idToken,
        Boolean rememberMe
) {
    public boolean rememberMeOrDefault() {
        return Boolean.TRUE.equals(rememberMe);
    }
}
