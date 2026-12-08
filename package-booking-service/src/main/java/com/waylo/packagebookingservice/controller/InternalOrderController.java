package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.dto.InternalOrderResponse;
import com.waylo.packagebookingservice.service.OrderService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import com.waylo.packagebookingservice.dto.FlightAffectedItem;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** Service-to-service only (X-Service-Token enforced by service-auth-common ServiceAuthFilter, never routed by the gateway). */
@RestController
@RequestMapping("/internal/orders")
public class InternalOrderController {

    private final OrderService orderService;
    private final com.waylo.packagebookingservice.service.FlightCarrierCancelService flightCarrierCancelService;

    public InternalOrderController(OrderService orderService,
                                   com.waylo.packagebookingservice.service.FlightCarrierCancelService flightCarrierCancelService) {
        this.orderService = orderService;
        this.flightCarrierCancelService = flightCarrierCancelService;
    }

    /** Used by notification-service: CONFIRMED, not-cancelled FLIGHT items of a flight (departureDate = UTC yyyy-MM-dd, optional). */
    @GetMapping("/flight-items")
    public ResponseEntity<ApiResponse<java.util.List<FlightAffectedItem>>> flightItems(
            @RequestParam String flightNumber,
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate departureDate) {
        return ResponseEntity.ok(ApiResponse.of(orderService.findAffectedFlightItems(flightNumber, departureDate)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<InternalOrderResponse>> get(@PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(orderService.getInternal(id)));
    }

    /** Called by payment-service after money is captured into escrow. Confirms hotel holds, sets CONFIRMED. Idempotent. */
    @PostMapping("/{id}/paid")
    public ResponseEntity<ApiResponse<InternalOrderResponse>> paid(@PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(orderService.markPaid(id), "Order marked paid"));
    }

    public record CarrierCancelRequest(java.util.List<UUID> busHoldIds, String message) { }

    /** bus-service only: the bus company cancelled a trip with sold tickets (BUS-COMPLIANCE section 5.4). Idempotent. */
    @PostMapping("/{id}/bus-carrier-cancel")
    public ResponseEntity<ApiResponse<Void>> busCarrierCancel(@PathVariable UUID id,
                                                              @org.springframework.web.bind.annotation.RequestBody CarrierCancelRequest req) {
        orderService.carrierCancelBus(id, req.busHoldIds() == null ? java.util.List.of() : req.busHoldIds(), req.message());
        return ResponseEntity.ok(ApiResponse.of(null, "Bus items refunded"));
    }

    public record FlightCarrierCancelRequest(String flightNumber, String message) { }

    /**
     * flight-service or admin tooling: the airline or Waylo cancelled the flight (FLIGHT-AGENT-CONTRACT.md 1.4). Full fare
     * and service fee refund. flightNumber null = every flight item of the order. Idempotent.
     */
    @PostMapping("/{id}/flight-carrier-cancel")
    public ResponseEntity<ApiResponse<Void>> flightCarrierCancel(@PathVariable UUID id,
                                                                 @org.springframework.web.bind.annotation.RequestBody FlightCarrierCancelRequest req) {
        flightCarrierCancelService.cancel(id, req.flightNumber(), req.message());
        return ResponseEntity.ok(ApiResponse.of(null, "Flight items and service fee refunded"));
    }
}
