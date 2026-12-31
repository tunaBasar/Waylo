package com.waylo.notificationservice.dto;

import com.waylo.notificationservice.domain.NotificationType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record NotificationRequest(
        @NotNull(message = "Customer ID is required") UUID customerId,
        UUID bookingId,
        @NotNull(message = "Notification type is required") NotificationType type,
        @NotBlank(message = "Recipient is required") String recipient,
        String subject,
        @NotBlank(message = "Body is required") String body,
        /** DECISIONS-3112 9.3: the language of subject and body ("tr", "en"), null = Turkish. */
        String language
) {
    public NotificationRequest(UUID customerId, UUID bookingId, NotificationType type, String recipient, String subject, String body) {
        this(customerId, bookingId, type, recipient, subject, body, null);
    }
}
