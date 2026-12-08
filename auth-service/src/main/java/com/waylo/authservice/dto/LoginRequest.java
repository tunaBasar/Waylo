package com.waylo.authservice.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

/** rememberMe (D73): true = 30-day refresh family, false or missing = 12 hours. */
public record LoginRequest(
        @NotBlank(message = "E-posta gerekli") @Email String email,
        @NotBlank(message = "Şifre gerekli") String password,
        Boolean rememberMe
) {
    public LoginRequest(String email, String password) {
        this(email, password, null);
    }

    public boolean rememberMeOrDefault() {
        return Boolean.TRUE.equals(rememberMe);
    }
}
