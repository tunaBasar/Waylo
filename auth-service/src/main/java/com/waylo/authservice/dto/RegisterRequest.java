package com.waylo.authservice.dto;

import com.waylo.authservice.validation.StrongPassword;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

@StrongPassword(passwordField = "password", emailField = "email")
public record RegisterRequest(
        @NotBlank(message = "Ad gerekli") String firstName,
        @NotBlank(message = "Soyad gerekli") String lastName,
        @NotBlank(message = "E-posta gerekli") @Email(message = "Geçerli bir e-posta girin") String email,
        @NotBlank(message = "Şifre gerekli") @StrongPassword String password,
        /** Optional, the language chosen on the device ("tr" or "en"), so the first mail already fits. */
        String language
) {
    public RegisterRequest(String firstName, String lastName, String email, String password) {
        this(firstName, lastName, email, password, null);
    }
}
