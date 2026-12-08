package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.service.FlightTicketingService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** Service-to-service only (flight-seat-inventory-service): late DUFFEL ticketing outcome, idempotent (fox 08.12). */
@RestController
@RequestMapping("/internal/flight-ticketing")
public class InternalFlightTicketingController {

    public record Outcome(String status, String pnr, String ticketNumber, String airline, String failureCode) {}

    private final FlightTicketingService service;

    public InternalFlightTicketingController(FlightTicketingService service) { this.service = service; }

    @PostMapping("/{holdId}")
    public ResponseEntity<Void> report(@PathVariable UUID holdId, @RequestBody Outcome o) {
        if (!"CONFIRMED".equals(o.status()) && !"FAILED".equals(o.status())) {
            throw new IllegalArgumentException("status must be CONFIRMED or FAILED");
        }
        service.report(holdId, o.status(), o.pnr(), o.ticketNumber(), o.airline(), o.failureCode());
        return ResponseEntity.noContent().build();
    }
}
