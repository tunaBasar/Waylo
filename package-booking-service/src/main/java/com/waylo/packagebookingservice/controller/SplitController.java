package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.dto.SplitDtos;
import com.waylo.packagebookingservice.service.SplitService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** Split bill customer API (SPLIT-BILL-CONTRACT.md section 2). X-User-Id comes from the gateway JWT check. */
@RestController
public class SplitController {

    private final SplitService splitService;
    private final com.waylo.packagebookingservice.service.LegalAcceptanceService legalAcceptance;

    public SplitController(SplitService splitService, com.waylo.packagebookingservice.service.LegalAcceptanceService legalAcceptance) {
        this.splitService = splitService;
        this.legalAcceptance = legalAcceptance;
    }

    @PostMapping("/api/orders/{id}/split")
    public ResponseEntity<ApiResponse<SplitDtos.SplitResponse>> create(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID id, @RequestBody SplitDtos.CreateSplitRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(splitService.create(userId, id, request == null ? null : request.participantIds(),
                        request == null ? null : request.ownerParts(), request == null ? null : request.parts()), "Order split"));
    }

    @GetMapping("/api/orders/{id}/split")
    public ResponseEntity<ApiResponse<SplitDtos.SplitResponse>> get(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(splitService.get(userId, id)));
    }

    @PostMapping("/api/orders/{id}/split/shares/{shareId}/accept")
    public ResponseEntity<ApiResponse<SplitDtos.SplitResponse>> accept(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID id, @PathVariable UUID shareId) {
        return ResponseEntity.ok(ApiResponse.of(splitService.accept(userId, id, shareId), "Share accepted"));
    }

    @PostMapping("/api/orders/{id}/split/shares/{shareId}/decline")
    public ResponseEntity<ApiResponse<SplitDtos.SplitResponse>> decline(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID id, @PathVariable UUID shareId) {
        return ResponseEntity.ok(ApiResponse.of(splitService.decline(userId, id, shareId), "Share declined"));
    }

    @PostMapping("/api/orders/{id}/split/shares/{shareId}/reassign")
    public ResponseEntity<ApiResponse<SplitDtos.SplitResponse>> reassign(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID id, @PathVariable UUID shareId, @RequestBody SplitDtos.ReassignRequest request) {
        return ResponseEntity.ok(ApiResponse.of(splitService.reassign(userId, id, shareId,
                request == null ? null : request.participantId()), "Share reassigned"));
    }

    @PostMapping("/api/orders/{id}/split/cancel")
    public ResponseEntity<ApiResponse<SplitDtos.SplitResponse>> cancel(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(splitService.cancel(userId, id), "Split and order cancelled"));
    }

    @PostMapping("/api/orders/{id}/split/shares/{shareId}/consent-requests")
    public ResponseEntity<ApiResponse<SplitDtos.ConsentRequestResponse>> consent(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID id, @PathVariable UUID shareId) {
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(ApiResponse.of(splitService.requestConsent(userId, id, shareId), "Consent code sent to the share's participant"));
    }

    @PostMapping("/api/orders/{id}/split/shares/{shareId}/payment-intent")
    public ResponseEntity<ApiResponse<SplitDtos.ShareIntentResponse>> paymentIntent(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID id, @PathVariable UUID shareId, @RequestBody(required = false) SplitDtos.PaymentIntentRequest request) {
        legalAcceptance.requireIfEnabled(userId, id, shareId); // DECISIONS-3112 6.4, off by default
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(splitService.createPaymentIntent(userId, id, shareId,
                request == null ? null : request.consentCode()), "Share payment intent created"));
    }

    @GetMapping("/api/split-invitations")
    public ResponseEntity<ApiResponse<List<SplitDtos.InvitationResponse>>> invitations(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId) {
        return ResponseEntity.ok(ApiResponse.of(splitService.invitations(userId)));
    }
}
