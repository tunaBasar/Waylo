package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.exception.AccessDeniedException;
import com.waylo.paymentservice.exception.AuthenticationRequiredException;
import com.waylo.paymentservice.service.PublicPricingService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** ADMIN: the "paid within N business days" setting (V25). null clears it. */
@RestController
@RequestMapping("/api/admin/payout-settings")
public class AdminPayoutSettingController {

    public record PayoutSettingBody(Integer payoutBusinessDays) {}

    private final PublicPricingService pricing;

    public AdminPayoutSettingController(PublicPricingService pricing) {
        this.pricing = pricing;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<PayoutSettingBody>> get(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role) {
        requireAdmin(userId, role);
        return ResponseEntity.ok(ApiResponse.of(new PayoutSettingBody(pricing.payoutBusinessDays())));
    }

    @PutMapping
    public ResponseEntity<ApiResponse<PayoutSettingBody>> put(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestBody PayoutSettingBody body) {
        requireAdmin(userId, role);
        return ResponseEntity.ok(ApiResponse.of(new PayoutSettingBody(
                pricing.setPayoutBusinessDays(body.payoutBusinessDays(), userId))));
    }

    private static void requireAdmin(UUID userId, String role) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        if (!"ADMIN".equals(role)) throw new AccessDeniedException("Administrator role required");
    }
}
