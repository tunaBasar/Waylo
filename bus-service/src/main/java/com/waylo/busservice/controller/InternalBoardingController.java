package com.waylo.busservice.controller;

import com.waylo.busservice.dto.ApiResponse;
import com.waylo.busservice.service.BoardingService;
import com.waylo.busservice.service.BoardingService.ArrivedResult;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** BUS-BOARDING-CONTRACT.md 2: package-booking tells after a BUS voucher redeem that the booking has arrived. */
@RestController
@RequestMapping("/internal/bus-bookings")
public class InternalBoardingController {

    private final BoardingService boarding;
    private final com.waylo.busservice.service.BusPlateService plates;

    public InternalBoardingController(BoardingService boarding, com.waylo.busservice.service.BusPlateService plates) {
        this.boarding = boarding;
        this.plates = plates;
    }

    /** y10-3: the plate of the bus of this booking's trip (read at display time, the company may change the bus). */
    @GetMapping("/{bookingId}/plate")
    public ApiResponse<com.waylo.busservice.service.BusPlateService.Plate> plate(@PathVariable UUID bookingId) {
        return ApiResponse.of(plates.plate(bookingId));
    }

    public record ArrivedRequest(UUID userId) { }

    @PostMapping("/{bookingId}/arrived")
    public ApiResponse<ArrivedResult> arrived(@PathVariable UUID bookingId, @RequestBody ArrivedRequest req) {
        return ApiResponse.of(boarding.arrived(bookingId, req == null ? null : req.userId()));
    }
}
