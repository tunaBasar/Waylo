package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.service.ServiceFeeRefundService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** package-booking-service only: refund the flight service fee after an airline, Waylo or admin cancel (FLIGHT-AGENT 1.4). */
@RestController
public class InternalServiceFeeController {

    private final ServiceFeeRefundService refunds;

    public InternalServiceFeeController(ServiceFeeRefundService refunds) {
        this.refunds = refunds;
    }

    public record RefundRequest(java.util.List<ServiceFeeRefundService.ItemFee> items) { }

    @PostMapping("/internal/payments/orders/{orderId}/service-fee/refund")
    public ResponseEntity<ApiResponse<ServiceFeeRefundService.Result>> refund(@PathVariable UUID orderId,
                                                                             @org.springframework.web.bind.annotation.RequestBody RefundRequest req) {
        return ResponseEntity.ok(ApiResponse.of(refunds.refund(orderId, req == null ? null : req.items()), "Service fee refunded"));
    }
}
