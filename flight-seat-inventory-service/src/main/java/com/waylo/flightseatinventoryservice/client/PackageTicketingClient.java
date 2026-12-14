package com.waylo.flightseatinventoryservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

import java.util.UUID;

/**
 * package-booking: late outcome of a DUFFEL ticket whose first try ended TICKETING_UNKNOWN (DUFFEL-ADAPTER-CONTRACT.md 3.3).
 * Idempotent on the package-booking side; signed X-Service-Token added by service-auth-common.
 */
@FeignClient(name = "package-booking-service", contextId = "flightTicketing", path = "/internal/flight-ticketing")
public interface PackageTicketingClient {

    /** status CONFIRMED (pnr, ticketNumber, airline set) or FAILED (failureCode set). */
    record Outcome(String status, String pnr, String ticketNumber, String airline, String failureCode,
                   java.math.BigDecimal seatsRefundAmount) {
        /** Without refused Duffel seats (SEAT-MAP-CONTRACT.md 6.3). */
        public Outcome(String status, String pnr, String ticketNumber, String airline, String failureCode) {
            this(status, pnr, ticketNumber, airline, failureCode, null);
        }
    }

    @PostMapping("/{holdId}")
    void report(@PathVariable("holdId") UUID holdId, @RequestBody Outcome outcome);
}
