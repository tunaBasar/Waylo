package com.waylo.carrentalservice.controller;

import com.waylo.carrentalservice.dto.ApiResponse;
import com.waylo.carrentalservice.dto.CarDtos.HoldDto;
import com.waylo.carrentalservice.dto.CarDtos.HoldRequest;
import com.waylo.carrentalservice.service.HoldService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/internal/car-holds")
public class InternalCarHoldController {

    private final HoldService holds;
    private final com.waylo.carrentalservice.service.RentalPickupService pickups;

    public InternalCarHoldController(HoldService holds, com.waylo.carrentalservice.service.RentalPickupService pickups) {
        this.holds = holds;
        this.pickups = pickups;
    }

    @PostMapping
    public ApiResponse<HoldDto> hold(@Valid @RequestBody HoldRequest req) { return ApiResponse.of(holds.hold(req)); }

    @PostMapping("/{id}/confirm")
    public ApiResponse<HoldDto> confirm(@PathVariable UUID id) { return ApiResponse.of(holds.confirm(id)); }

    @PostMapping("/{id}/extend")
    public ApiResponse<HoldDto> extend(@PathVariable UUID id, @Valid @RequestBody ExtendRequest req) {
        return ApiResponse.of(holds.extend(id, req.until()));
    }

    public record ExtendRequest(@jakarta.validation.constraints.NotNull java.time.Instant until) { }

    @PostMapping("/{id}/release")
    public ApiResponse<HoldDto> release(@PathVariable UUID id) {
        // DECISIONS-3112 1.2: a handed over car is never given back to the stock by a cancel
        if (pickups.isPickedUp(id)) {
            throw new com.waylo.carrentalservice.exception.BusinessRuleException("RENTAL_PICKED_UP",
                    com.waylo.carrentalservice.service.RentalPickupService.PICKED_UP_TEXT);
        }
        return ApiResponse.of(holds.release(id));
    }
}
