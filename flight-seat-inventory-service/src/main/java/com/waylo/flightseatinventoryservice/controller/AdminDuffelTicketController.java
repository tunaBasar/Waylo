package com.waylo.flightseatinventoryservice.controller;

import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.supplier.FlightSupplierRouter;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FlightHold;
import com.waylo.flightseatinventoryservice.supplier.duffel.DuffelFlightSupplier;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Admin (fox D98): DUFFEL tickets paid but without e-tickets after 30 minutes ("Bilet gecikiyor") and holds the job
 * could not cancel at Duffel (TICKETING_REVIEW); "Duffel'de iptal et" runs the 24-hour cancel at once. ADMIN only
 * (SeatAccessFilter).
 */
@RestController
@RequestMapping("/api/admin/duffel-tickets")
public class AdminDuffelTicketController {

    private final FlightSupplierRouter supplier;

    public AdminDuffelTicketController(FlightSupplierRouter supplier) { this.supplier = supplier; }

    @GetMapping
    public ApiResponse<List<DuffelFlightSupplier.LateTicket>> list() {
        return ApiResponse.of(supplier.lateDuffelTickets());
    }

    @PostMapping("/{holdId}/cancel-at-duffel")
    public ApiResponse<FlightHold> cancelAtDuffel(@PathVariable UUID holdId) {
        return ApiResponse.of(supplier.cancelDuffelLateTicket(holdId));
    }
}
