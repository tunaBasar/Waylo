package com.waylo.flightseatinventoryservice.controller;

import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.dto.FlightDtos.HoldRequest;
import com.waylo.flightseatinventoryservice.supplier.FlightSupplierRouter;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FlightHold;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.HoldCommand;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.RefundQuote;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** Holds of every supplier; INTERNAL or DUFFEL is chosen by {@link FlightSupplierRouter}. */
@RestController
@RequestMapping("/internal/flight-holds")
public class InternalFlightHoldController {

    private final FlightSupplierRouter supplier;

    public InternalFlightHoldController(FlightSupplierRouter supplier) { this.supplier = supplier; }

    @PostMapping
    public ApiResponse<FlightHold> hold(@Valid @RequestBody HoldRequest r) {
        return ApiResponse.of(supplier.hold(new HoldCommand(r.offerId(), r.seatNumber(), r.passengerFirstName(),
                r.passengerLastName(), r.principalUserId(), r.idempotencyKey(), r.orderCorrelationId(),
                r.identityType(), r.identityNumber(), r.nationality(), r.passengerGender(), r.passengerBirthDate(),
                r.passengerEmail(), r.passengerPhone(), r.passportNumber(), r.passportCountry(), r.passportExpiry(),
                r.seats(), r.passengers(), r.bags(), r.passengerType())));
    }

    @GetMapping("/{id}")
    public ApiResponse<FlightHold> get(@PathVariable UUID id) { return ApiResponse.of(supplier.getHold(id)); }

    @PostMapping("/{id}/confirm")
    public ApiResponse<FlightHold> confirm(@PathVariable UUID id) { return ApiResponse.of(supplier.confirm(id)); }

    @PostMapping("/{id}/release")
    public ApiResponse<FlightHold> release(@PathVariable UUID id) { return ApiResponse.of(supplier.release(id)); }

    @PostMapping("/{id}/extend")
    public ApiResponse<FlightHold> extend(@PathVariable UUID id, @Valid @RequestBody ExtendRequest r) {
        return ApiResponse.of(supplier.extend(id, r.until()));
    }

    public record ExtendRequest(@jakarta.validation.constraints.NotNull java.time.Instant until) { }

    @GetMapping("/{id}/refund-quote")
    public ApiResponse<RefundQuote> refundQuote(@PathVariable UUID id) { return ApiResponse.of(supplier.refundQuote(id)); }

    /** DUFFEL: confirms exactly this quote (409 REFUND_QUOTE_EXPIRED when expired or replaced). */
    @PostMapping("/{id}/refund-quote/{quoteId}/confirm")
    public ApiResponse<RefundQuote> confirmRefund(@PathVariable UUID id, @PathVariable String quoteId) {
        return ApiResponse.of(supplier.confirmRefund(id, quoteId));
    }
}
