package com.waylo.authservice.dto;

import com.waylo.authservice.domain.User;

import java.time.LocalDateTime;
import java.util.UUID;

public record UserProfileResponse(
        UUID id,
        String email,
        String firstName,
        String lastName,
        String role,
        boolean emailVerified,
        LocalDateTime createdAt,
        /** "tr", "en" or null when the account never chose (DECISIONS-3112 9.3). */
        String language
) {
    public UserProfileResponse(UUID id, String email, String firstName, String lastName, String role, boolean emailVerified,
                               LocalDateTime createdAt) {
        this(id, email, firstName, lastName, role, emailVerified, createdAt, null);
    }

    public static UserProfileResponse from(User u) {
        return new UserProfileResponse(
                u.getId(),
                u.getEmail(),
                u.getFirstName(),
                u.getLastName(),
                u.getRole().name(),
                u.isEmailVerified(),
                u.getCreatedAt(),
                u.getLanguage()
        );
    }
}
