package com.waylo.notificationservice.service;

import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.dto.NotificationResponse;

import java.util.List;
import java.util.UUID;

public interface NotificationService {
    NotificationResponse send(NotificationRequest request);
    NotificationResponse getById(UUID id);
    List<NotificationResponse> getAll();

    /** One admin page, newest first then id, with the total (hog 01.01.2027). */
    record AdminPage(List<NotificationResponse> items, long total) { }

    AdminPage adminPage(java.util.Collection<com.waylo.notificationservice.domain.NotificationStatus> statuses, int page, int size);
    List<NotificationResponse> getByCustomerId(UUID customerId);
    /** The customer's own bell list: one entry per event, not one per channel (PERSONA-FIXES 9.7). */
    List<NotificationResponse> getInbox(UUID customerId);
    List<NotificationResponse> getByBookingId(UUID bookingId);
    NotificationResponse retry(UUID id);
    List<NotificationResponse> getByStatus(com.waylo.notificationservice.domain.NotificationStatus status);
    /** Retries up to batchSize due FAILED rows, returns how many were attempted. */
    int retryDue(int batchSize);
}
