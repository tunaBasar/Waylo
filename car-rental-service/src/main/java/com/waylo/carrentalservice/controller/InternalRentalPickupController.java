package com.waylo.carrentalservice.controller;

import com.waylo.carrentalservice.dto.ApiResponse;
import com.waylo.carrentalservice.service.RentalPickupService;
import com.waylo.carrentalservice.service.RentalPickupService.PickupRequest;
import com.waylo.carrentalservice.service.RentalPickupService.PickupResponse;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** DECISIONS-3112 1.1: internal, idempotent pickup called by the QR scan of package-booking-service. */
@RestController
@RequestMapping("/internal/rentals")
public class InternalRentalPickupController {

    private final RentalPickupService pickups;
    private final com.waylo.carrentalservice.service.RentalStateService states;

    public InternalRentalPickupController(RentalPickupService pickups, com.waylo.carrentalservice.service.RentalStateService states) {
        this.pickups = pickups;
        this.states = states;
    }

    /** s2-3: read only handover state (picked up, last return record) for the cancel guard and the reconcile job. */
    @GetMapping("/{id}/state")
    public ApiResponse<com.waylo.carrentalservice.service.RentalStateService.RentalState> state(@PathVariable UUID id) {
        return ApiResponse.of(states.state(id));
    }

    @PostMapping("/{id}/pickup")
    public ApiResponse<PickupResponse> pickup(@PathVariable UUID id, @RequestBody(required = false) PickupRequest req) {
        return ApiResponse.of(pickups.pickup(id, req));
    }
}
