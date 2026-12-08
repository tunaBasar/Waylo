package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.domain.PayoutProfile;
import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.dto.PayoutProfileDtos;
import com.waylo.paymentservice.service.PayoutProfileService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** Admin review of "Ödeme alma bilgileri" (IYZICO-CONTRACT.md 2.4-2.6). X-User-Role = ADMIN, checked in the service. */
@RestController
@RequestMapping("/api/admin")
public class AdminPayoutProfileController {

    private final PayoutProfileService service;

    public AdminPayoutProfileController(PayoutProfileService service) {
        this.service = service;
    }

    @GetMapping("/payout-profiles")
    public ResponseEntity<ApiResponse<List<PayoutProfileDtos.PayoutProfileResponse>>> list(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam(required = false) PayoutProfile.Status status, @RequestParam(defaultValue = "50") int size) {
        return ResponseEntity.ok(ApiResponse.of(service.adminList(userId, role, status, size)));
    }

    @PostMapping("/payout-profiles/{id}/approve")
    public ResponseEntity<ApiResponse<PayoutProfileDtos.PayoutProfileResponse>> approve(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.approve(userId, role, id)));
    }

    /** "Tekrar dene" after SYNC_FAILED: the same provider sync as approve. */
    @PostMapping("/payout-profiles/{id}/retry-sync")
    public ResponseEntity<ApiResponse<PayoutProfileDtos.PayoutProfileResponse>> retrySync(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.approve(userId, role, id)));
    }

    @PostMapping("/payout-profiles/{id}/reject")
    public ResponseEntity<ApiResponse<PayoutProfileDtos.PayoutProfileResponse>> reject(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id,
            @RequestBody PayoutProfileDtos.RejectRequest body) {
        return ResponseEntity.ok(ApiResponse.of(service.reject(userId, role, id, body == null ? null : body.reason())));
    }

    @GetMapping("/organizations/{organizationId}/payout-profile")
    public ResponseEntity<ApiResponse<PayoutProfileDtos.PayoutProfileResponse>> get(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID organizationId) {
        return ResponseEntity.ok(ApiResponse.of(service.adminGet(userId, role, organizationId)));
    }

    /** 2.5: Waylo's own organisations (and EXEMPT partners) are filled by an admin; lands in SUBMITTED. */
    @PutMapping("/organizations/{organizationId}/payout-profile")
    public ResponseEntity<ApiResponse<PayoutProfileDtos.PayoutProfileResponse>> put(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID organizationId,
            @RequestBody PayoutProfileDtos.PayoutProfileRequest body) {
        return ResponseEntity.ok(ApiResponse.of(service.adminPut(userId, role, organizationId, body)));
    }

    /** 2.6: "Ödeme alamıyor" badge of the admin organisations list. */
    @GetMapping("/payout-readiness")
    public ResponseEntity<ApiResponse<List<PayoutProfileDtos.PayoutReadiness>>> readiness(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam(required = false) List<UUID> organizationIds) {
        return ResponseEntity.ok(ApiResponse.of(service.readiness(userId, role, organizationIds)));
    }
}
