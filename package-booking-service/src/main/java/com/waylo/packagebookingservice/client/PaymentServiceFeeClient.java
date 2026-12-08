package com.waylo.packagebookingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;

import java.math.BigDecimal;
import java.util.UUID;

/** payment-service: refund of the flight service fee after an airline, Waylo or admin cancel (FLIGHT-AGENT 1.4). */
@FeignClient(name = "payment-service", contextId = "paymentServiceFeeClient", path = "/internal/payments",
        configuration = PaymentFeignConfig.class)
public interface PaymentServiceFeeClient {

    /** Idempotent per order item: refunds the fee of each listed carrier-cancelled item once. */
    @PostMapping("/orders/{orderId}/service-fee/refund")
    Envelope<Result> refund(@PathVariable("orderId") UUID orderId, @org.springframework.web.bind.annotation.RequestBody RefundRequest request);

    record ItemFee(UUID orderItemId, BigDecimal amount) {}

    record RefundRequest(java.util.List<ItemFee> items) {}

    record Result(UUID orderId, BigDecimal refunded, String currency) {}

    record Envelope<T>(boolean success, T data, String message) {}
}
