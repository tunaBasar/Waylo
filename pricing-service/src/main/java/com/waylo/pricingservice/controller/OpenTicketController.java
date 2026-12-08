package com.waylo.pricingservice.controller;

import com.waylo.pricingservice.service.OpenTicketService;
import com.waylo.pricingservice.service.OpenTicketService.OpenTicket;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * Open tickets (BUS-COMPLIANCE-CONTRACT.md section 5.2). POST is internal (package-booking-service, signed service
 * token); GET lists the caller's own coupons (X-User-Id from the gateway).
 */
@RestController
public class OpenTicketController {

    public record IssueRequest(@NotNull UUID sourceOrderId, @NotNull String customerId, @NotNull BigDecimal amount,
                               String currency) { }

    private final OpenTicketService service;

    public OpenTicketController(OpenTicketService service) {
        this.service = service;
    }

    @PostMapping("/internal/pricing/open-tickets")
    public ResponseEntity<OpenTicket> issue(@RequestBody @Valid IssueRequest req) {
        return ResponseEntity.ok(service.issue(req.sourceOrderId(), req.customerId(), req.amount(), req.currency()));
    }

    @GetMapping("/api/open-tickets/me")
    public ResponseEntity<List<OpenTicket>> mine(@RequestHeader("X-User-Id") String userId) {
        return ResponseEntity.ok(service.mine(userId));
    }

    /** BUS-COMPLIANCE 10.2, payment-service only: expired unused coupons whose liability becomes income. */
    @GetMapping("/internal/pricing/open-tickets/expired")
    public ResponseEntity<List<OpenTicket>> expired() {
        return ResponseEntity.ok(service.expiredUnused());
    }
}
