package com.waylo.packagebookingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

import java.math.BigDecimal;
import java.util.UUID;

/** payment-service share intents (SPLIT-BILL-CONTRACT.md section 3). Signed X-Service-Token is added globally. */
@FeignClient(name = "payment-service", contextId = "paymentShareClient", path = "/internal/payments",
        configuration = PaymentFeignConfig.class)
public interface PaymentShareClient {

    @PostMapping("/orders/{orderId}/share-intents")
    Envelope<ShareIntentDto> createShareIntent(@PathVariable("orderId") UUID orderId, @RequestBody ShareIntentRequest request);

    /** Before confirmation: refunds every captured share intent of the order in full. Idempotent. */
    @PostMapping("/orders/{orderId}/share-intents/refund")
    Envelope<java.util.List<ShareIntentDto>> refundShareIntents(@PathVariable("orderId") UUID orderId);

    /** offset: sum of the shares before this one in the canonical order (SPLIT-BILL-CONTRACT.md 7.1), scale 2. */
    record ShareIntentRequest(UUID shareId, UUID payerId, BigDecimal amount, String currency, BigDecimal offset) {}

    /** Only the fields package-booking needs; payment-service may return more. id is accepted as an alias of intentId. */
    record ShareIntentDto(UUID intentId, UUID id, BigDecimal amount, String currency) {
        public UUID resolvedId() { return intentId != null ? intentId : id; }
    }

    record Envelope<T>(boolean success, T data, String message) {}
}
