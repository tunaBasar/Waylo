package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.service.FlightTicketingService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** Service-to-service only (flight-seat-inventory-service): late DUFFEL ticketing outcome, idempotent (fox 08.12). */
@RestController
@RequestMapping("/internal/flight-ticketing")
public class InternalFlightTicketingController {

    /** seatsRefundAmount: TRY hold price of Duffel seats refused at ticketing (SEAT-MAP-CONTRACT.md 6.3), null when none. */
    public record Outcome(String status, String pnr, String ticketNumber, String airline, String failureCode,
                          java.math.BigDecimal seatsRefundAmount) {
        public Outcome(String status, String pnr, String ticketNumber, String airline, String failureCode) {
            this(status, pnr, ticketNumber, airline, failureCode, null);
        }
    }

    private final FlightTicketingService service;

    public InternalFlightTicketingController(FlightTicketingService service) { this.service = service; }

    @PostMapping("/{holdId}")
    public ResponseEntity<Void> report(@PathVariable UUID holdId, @RequestBody Outcome o) {
        if (!"CONFIRMED".equals(o.status()) && !"FAILED".equals(o.status())) {
            throw new IllegalArgumentException("status must be CONFIRMED or FAILED");
        }
        if (o.seatsRefundAmount() == null) {
            service.report(holdId, o.status(), o.pnr(), o.ticketNumber(), o.airline(), o.failureCode());
        } else {
            service.report(holdId, o.status(), o.pnr(), o.ticketNumber(), o.airline(), o.failureCode(), o.seatsRefundAmount());
        }
        return ResponseEntity.noContent().build();
    }
}
