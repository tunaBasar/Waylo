package com.waylo.pricingservice.controller;

import com.waylo.pricingservice.service.ServiceFeeService;
import com.waylo.pricingservice.service.ServiceFeeService.Change;
import com.waylo.pricingservice.service.ServiceFeeService.Fee;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;

/**
 * Service fee (FLIGHT-AGENT-CONTRACT.md section 1). Admin: read, change (audited), history. Internal: the fee a new order
 * uses (package-booking-service). Public: the fee shown on the flight offer and cart before payment (section 1.2).
 */
@RestController
public class ServiceFeeController {

    public record UpdateRequest(@NotNull BigDecimal amount, @NotNull Boolean enabled) { }

    private final ServiceFeeService fees;

    public ServiceFeeController(ServiceFeeService fees) {
        this.fees = fees;
    }

    @GetMapping("/api/admin/service-fees/{vertical}")
    public ResponseEntity<Fee> adminGet(@PathVariable String vertical) {
        return ResponseEntity.ok(fees.get(vertical));
    }

    @PutMapping("/api/admin/service-fees/{vertical}")
    public ResponseEntity<Fee> update(@PathVariable String vertical, @RequestBody @Valid UpdateRequest req,
                                      @RequestHeader(value = "X-User-Id", required = false) String adminId) {
        return ResponseEntity.ok(fees.update(vertical, req.amount(), req.enabled(), adminId));
    }

    @GetMapping("/api/admin/service-fees/{vertical}/history")
    public ResponseEntity<List<Change>> history(@PathVariable String vertical) {
        return ResponseEntity.ok(fees.history(vertical));
    }

    @GetMapping("/internal/pricing/service-fees/{vertical}")
    public ResponseEntity<Fee> internal(@PathVariable String vertical) {
        return ResponseEntity.ok(fees.get(vertical));
    }

    @GetMapping("/api/service-fees/{vertical}")
    public ResponseEntity<Fee> publicFee(@PathVariable String vertical) {
        Fee f = fees.get(vertical);
        return ResponseEntity.ok(new Fee(f.vertical(), f.amount(), f.currency(), f.enabled(), null, null));
    }
}
