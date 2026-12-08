package com.waylo.paymentservice.controller;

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
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** "Ödeme alma bilgileri" (IYZICO-CONTRACT.md 2.3). The body holds a TCKN/VKN: never logged, never echoed. */
@RestController
@RequestMapping("/api/partner/organizations/{organizationId}/payout-profile")
public class PartnerPayoutProfileController {

    private final PayoutProfileService service;

    public PartnerPayoutProfileController(PayoutProfileService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<PayoutProfileDtos.PayoutProfileResponse>> get(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID organizationId) {
        return ResponseEntity.ok(ApiResponse.of(service.get(userId, organizationId)));
    }

    @PutMapping
    public ResponseEntity<ApiResponse<PayoutProfileDtos.PayoutProfileResponse>> put(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID organizationId,
            @RequestBody PayoutProfileDtos.PayoutProfileRequest body) {
        return ResponseEntity.ok(ApiResponse.of(service.put(userId, organizationId, body), "Payout profile saved as draft"));
    }

    @PostMapping("/submit")
    public ResponseEntity<ApiResponse<PayoutProfileDtos.PayoutProfileResponse>> submit(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID organizationId) {
        return ResponseEntity.ok(ApiResponse.of(service.submit(userId, organizationId), "Payout profile submitted for review"));
    }
}
