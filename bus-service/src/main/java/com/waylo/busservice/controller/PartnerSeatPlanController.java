package com.waylo.busservice.controller;

import com.waylo.busservice.dto.ApiResponse;
import com.waylo.busservice.dto.SeatPlanDtos.SeatBlockRequest;
import com.waylo.busservice.dto.SeatPlanDtos.SeatBlockResponse;
import com.waylo.busservice.dto.SeatPlanDtos.SeatPlan;
import com.waylo.busservice.service.SeatBlockService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** DECISIONS-3112 3.2 and 3.3: "Koltuk planı" of one trip and the seats the company sold itself. BUS_MANAGE, own trips. */
@RestController
@RequestMapping("/api/bus-partner/organizations/{orgId}/trips/{tripId}")
public class PartnerSeatPlanController {

    private final SeatBlockService service;

    public PartnerSeatPlanController(SeatBlockService service) { this.service = service; }

    @GetMapping("/seat-plan")
    public ApiResponse<SeatPlan> plan(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId, @PathVariable UUID tripId,
                                      @RequestParam(required = false) Integer fromSeq, @RequestParam(required = false) Integer toSeq) {
        return ApiResponse.of(service.plan(user, orgId, tripId, fromSeq, toSeq));
    }

    @PostMapping("/seat-blocks")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<List<SeatBlockResponse>> block(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                                      @PathVariable UUID tripId, @Valid @RequestBody SeatBlockRequest req) {
        return ApiResponse.of(service.block(user, orgId, tripId, req));
    }

    @DeleteMapping("/seat-blocks/{blockId}")
    public ApiResponse<SeatBlockResponse> release(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                                  @PathVariable UUID tripId, @PathVariable UUID blockId) {
        return ApiResponse.of(service.release(user, orgId, tripId, blockId));
    }
}
