package com.waylo.pricingservice.controller;

import com.waylo.pricingservice.dto.QuoteRequest;
import com.waylo.pricingservice.dto.QuoteResponse;
import com.waylo.pricingservice.service.QuoteService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * Internal service-to-service endpoints (§3).
 * Protected by service-auth-common ServiceAuthFilter.
 */
@RestController
@RequestMapping("/internal/pricing")
public class QuoteController {

    private final QuoteService quoteService;
    private final com.waylo.pricingservice.service.TaxService taxService;

    public QuoteController(QuoteService quoteService, com.waylo.pricingservice.service.TaxService taxService) {
        this.quoteService = quoteService;
        this.taxService = taxService;
    }

    /**
     * Compute a pricing quote with optional promo code.
     * POST /internal/pricing/quote
     */
    @PostMapping("/quote")
    public ResponseEntity<QuoteResponse> quote(@RequestBody @Valid QuoteRequest request) {
        return ResponseEntity.ok(quoteService.computeQuote(request));
    }

    public record TaxLinesRequest(String vertical, UUID supplierOrganizationId, java.time.LocalDate serviceDate,
                                  java.math.BigDecimal amount) {}

    /**
     * IYZICO-CONTRACT.md 9.1: the dated tax lines of a sale, for an order item that got none at order time (pricing was
     * unavailable and the item was sold at gross). Same rates and split as a quote; no reservation.
     */
    @PostMapping("/tax-lines")
    public ResponseEntity<java.util.List<com.waylo.pricingservice.dto.TaxLine>> taxLines(@RequestBody TaxLinesRequest request) {
        return ResponseEntity.ok(taxService.linesFor(request.vertical(), request.supplierOrganizationId(), request.serviceDate(),
                request.amount()));
    }

    /**
     * Release a promo reservation by orderId. Idempotent: 200 even if no reservation exists.
     * POST /internal/pricing/reservations/{orderId}/release
     */
    @PostMapping("/reservations/{orderId}/release")
    public ResponseEntity<Void> releaseReservation(
            @PathVariable UUID orderId) {
        quoteService.releaseReservationByOrderId(orderId);
        return ResponseEntity.ok().build();
    }
}
