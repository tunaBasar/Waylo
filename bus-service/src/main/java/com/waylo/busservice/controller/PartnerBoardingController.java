package com.waylo.busservice.controller;

import com.waylo.busservice.dto.ApiResponse;
import com.waylo.busservice.service.BoardingService;
import com.waylo.busservice.service.BoardingService.BoardingList;
import com.waylo.busservice.service.BoardingService.BoardingRow;
import com.waylo.busservice.service.BoardingService.BoardingTrip;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** BUS-BOARDING-CONTRACT.md 5: the conductor's boarding list and its ticks. */
@RestController
@RequestMapping("/api/bus-partner/organizations/{orgId}")
public class PartnerBoardingController {

    private final BoardingService boarding;

    public PartnerBoardingController(BoardingService boarding) { this.boarding = boarding; }

    /** {boarded} as before, or V14 {state: BOARDED | NO_SHOW | NONE}; state wins when both are sent. */
    public record BoardedRequest(Boolean boarded, BoardingService.State state) {
        BoardingService.State resolved() {
            if (state != null) return state;
            return Boolean.TRUE.equals(boarded) ? BoardingService.State.BOARDED : BoardingService.State.NONE;
        }
    }

    @GetMapping("/boarding/trips")
    public ApiResponse<List<BoardingTrip>> trips(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId) {
        return ApiResponse.of(boarding.trips(user, orgId));
    }

    @GetMapping("/trips/{tripId}/boarding")
    public ApiResponse<BoardingList> list(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId, @PathVariable UUID tripId) {
        return ApiResponse.of(boarding.list(user, orgId, tripId));
    }

    @PutMapping("/tickets/{ticketId}/boarding")
    public ApiResponse<BoardingRow> ticket(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                           @PathVariable UUID ticketId, @RequestBody BoardedRequest req) {
        return ApiResponse.of(boarding.setTicket(user, orgId, ticketId, req.resolved()));
    }

    @PutMapping("/bookings/{bookingId}/boarding")
    public ApiResponse<List<BoardingRow>> booking(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                                  @PathVariable UUID bookingId, @RequestBody BoardedRequest req) {
        return ApiResponse.of(boarding.setBooking(user, orgId, bookingId, Boolean.TRUE.equals(req.boarded())));
    }

    /** V14: a seat the company sold itself ("Firma satışı"). */
    @PutMapping("/seat-blocks/{blockId}/boarding")
    public ApiResponse<BoardingRow> block(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                          @PathVariable UUID blockId, @RequestBody BoardedRequest req) {
        return ApiResponse.of(boarding.setBlock(user, orgId, blockId, req.resolved()));
    }
}
