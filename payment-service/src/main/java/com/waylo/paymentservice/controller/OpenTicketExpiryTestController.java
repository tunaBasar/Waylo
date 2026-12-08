package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.service.OpenTicketExpiryJob;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;

/**
 * Live acceptance only (scripts/test-bus.py, BUS-COMPLIANCE-CONTRACT.md 10.2): runs the daily open-ticket expiry job on
 * demand. The bean exists only with waylo.payments.open-ticket-expiry.test-trigger=true (scripts/docker-compose.bus-test.yml),
 * so the default and production stacks have no such route. Service token required like every /internal path.
 */
@RestController
@ConditionalOnProperty(name = "waylo.payments.open-ticket-expiry.test-trigger", havingValue = "true")
public class OpenTicketExpiryTestController {

    private final OpenTicketExpiryJob job;

    public OpenTicketExpiryTestController(OpenTicketExpiryJob job) {
        this.job = job;
    }

    @PostMapping("/internal/open-tickets/expiry-run")
    public ResponseEntity<ApiResponse<BigDecimal>> run() {
        return ResponseEntity.ok(ApiResponse.of(job.run(), "Open ticket expiry run"));
    }
}
