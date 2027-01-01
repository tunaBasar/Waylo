package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.service.LegalAcceptanceService;
import com.waylo.packagebookingservice.service.LegalAcceptanceService.AcceptRequest;
import com.waylo.packagebookingservice.service.LegalAcceptanceService.AcceptanceResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** DECISIONS-3112 6.4: the customer's acceptance of the order documents, and the internal check for payment-service. */
@RestController
public class LegalAcceptanceController {

    public record AcceptanceCheck(boolean accepted, boolean required) {}

    private final LegalAcceptanceService service;

    public LegalAcceptanceController(LegalAcceptanceService service) {
        this.service = service;
    }

    @PostMapping("/api/orders/{id}/legal-acceptance")
    public ResponseEntity<ApiResponse<AcceptanceResponse>> accept(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID id, @RequestBody(required = false) AcceptRequest request) {
        return ResponseEntity.ok(ApiResponse.of(service.accept(userId, id, request), "Acceptance stored"));
    }

    /** i3: the box was unticked; the acceptance stops counting until it is ticked again (kept as evidence). 204. */
    @org.springframework.web.bind.annotation.DeleteMapping("/api/orders/{id}/legal-acceptance")
    public ResponseEntity<Void> withdraw(@RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID id,
            @RequestParam(required = false) UUID shareId, @RequestParam(required = false) String channel) {
        service.withdraw(userId, id, shareId, channel);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/orders/{id}/legal-acceptance")
    public ResponseEntity<ApiResponse<List<AcceptanceResponse>>> mine(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.mine(userId, id)));
    }

    /** payment-service asks before a whole-order intent; `required` mirrors waylo.legal.require-acceptance of this service. */
    @GetMapping("/internal/orders/{id}/legal-acceptance")
    public ResponseEntity<ApiResponse<AcceptanceCheck>> check(@PathVariable UUID id, @RequestParam UUID userId,
            @RequestParam(required = false) UUID shareId) {
        return ResponseEntity.ok(ApiResponse.of(new AcceptanceCheck(service.hasAccepted(userId, id, shareId), service.isRequired())));
    }
}
