package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.client.AuthAccessClient;
import com.waylo.paymentservice.domain.Vertical;
import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.exception.AccessDeniedException;
import com.waylo.paymentservice.exception.AuthenticationRequiredException;
import com.waylo.paymentservice.service.CommissionService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/**
 * PERSONA-FIXES-CONTRACT 1.3: the commission rates in effect now for one organization. Same access check as the
 * earnings (FINANCE_READ). A vertical without a rate is left out. Optional {@code verticals} narrows the list.
 */
@RestController
@RequestMapping("/api/partner/organizations/{organizationId}/commission-rates")
public class PartnerCommissionRateController {

    private final CommissionService commissionService;
    private final AuthAccessClient authAccessClient;

    public PartnerCommissionRateController(CommissionService commissionService, AuthAccessClient authAccessClient) {
        this.commissionService = commissionService;
        this.authAccessClient = authAccessClient;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<CommissionService.EffectiveRate>>> rates(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID organizationId,
            @RequestParam(required = false) List<Vertical> verticals) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        AuthAccessClient.AccessDecision decision = authAccessClient.check(userId, organizationId, "FINANCE_READ");
        if (decision == null || !decision.allowed()) {
            throw new AccessDeniedException("Not allowed to view commission rates of this organization");
        }
        List<Vertical> wanted = verticals == null || verticals.isEmpty() ? Arrays.asList(Vertical.values()) : verticals;
        return ResponseEntity.ok(ApiResponse.of(commissionService.effectiveRates(organizationId, wanted, Instant.now())));
    }
}
