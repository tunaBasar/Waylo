package com.waylo.authservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * D144 1: the one question auth-service asks about orders: the open business of a user before the account is closed
 * (package-booking /internal/user-business, service token). auth-service does not interpret orders, it passes the list on.
 */
@FeignClient(name = "package-booking-service", contextId = "userBusiness")
public interface UserBusinessClient {

    /** refunds: on their way to the card, a warning only (D144, hog). */
    record Business(boolean blocking, List<Map<String, Object>> paidFuture, List<Map<String, Object>> unpaid, List<Map<String, Object>> splits,
                    List<Map<String, Object>> refunds) {}
    record Envelope(boolean success, Business data) {}

    @GetMapping("/internal/user-business/{userId}")
    Envelope get(@PathVariable("userId") UUID userId);

    @PostMapping("/internal/user-business/{userId}/close-unpaid")
    Envelope closeUnpaid(@PathVariable("userId") UUID userId);
}
