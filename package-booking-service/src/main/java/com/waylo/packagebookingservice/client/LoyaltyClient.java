package com.waylo.packagebookingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

import java.math.BigDecimal;
import java.util.UUID;

/** crm-service loyalty ledger (LOYALTY-CONTRACT.md 3.4, 4). Signed X-Service-Token is added globally. All calls idempotent. */
@FeignClient(name = "crm-service", contextId = "loyaltyClient", path = "/internal/loyalty", configuration = LoyaltyFeignConfig.class)
public interface LoyaltyClient {

    @PostMapping("/holds")
    Envelope<Entry> hold(@RequestBody HoldRequest request);

    @PostMapping("/orders/{orderId}/commit")
    Envelope<Entry> commit(@PathVariable("orderId") UUID orderId);

    @PostMapping("/orders/{orderId}/release")
    Envelope<Entry> release(@PathVariable("orderId") UUID orderId);

    @PostMapping("/orders/{orderId}/returns")
    Envelope<Entry> giveBack(@PathVariable("orderId") UUID orderId, @RequestBody ReturnRequest request);

    record HoldRequest(UUID customerId, UUID orderId, Integer points, BigDecimal orderTotal, String currency) {}

    record ReturnRequest(UUID orderItemId, Integer itemPoints, BigDecimal refundAmount, BigDecimal paidAmount, String key) {}

    record Entry(UUID id, String type, int points, UUID orderId, UUID orderItemId, String note) {}

    record Envelope<T>(boolean success, T data, String message) {}
}
