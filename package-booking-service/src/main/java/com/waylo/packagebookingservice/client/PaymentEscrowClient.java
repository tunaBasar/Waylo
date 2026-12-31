package com.waylo.packagebookingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;

import java.util.UUID;

/** Internal payment-service escrow API. Signed X-Service-Token is added globally (service-auth-common). */
@FeignClient(name = "payment-service", contextId = "paymentEscrowClient", path = "/internal/escrow-items",
        configuration = PaymentFeignConfig.class)
public interface PaymentEscrowClient {

    /** HELD -> REFUNDED (idempotent). 422 ESCROW_ALREADY_RELEASED when the supplier was already paid. */
    @PostMapping("/{orderItemId}/refund")
    Envelope<Object> refund(@PathVariable("orderItemId") UUID orderItemId);

    /** DUFFEL-ADAPTER-CONTRACT.md 3.5/4: refund of a ticketed DUFFEL item from SUPPLIER_SETTLEMENT, idempotent per item. */
    @PostMapping("/{orderItemId}/settled-refund")
    Envelope<java.math.BigDecimal> settledRefund(@PathVariable("orderItemId") UUID orderItemId,
                                                 @org.springframework.web.bind.annotation.RequestBody SettledRefund body);

    record SettledRefund(java.math.BigDecimal amount) {}

    /** fox 08.12: a DUFFEL ticket issued late (after TICKETING_UNKNOWN): HELD -> RELEASED to SUPPLIER_SETTLEMENT, idempotent. */
    @PostMapping("/{orderItemId}/settle-ticketed")
    Envelope<Object> settleTicketed(@PathVariable("orderItemId") UUID orderItemId);

    /**
     * SEAT-MAP-CONTRACT.md 6.3: settle with the refused Duffel seats' TRY hold price; payment refunds its share of the charged
     * amount to the customer and settles the rest. Idempotent per item.
     */
    @PostMapping("/{orderItemId}/settle-ticketed")
    Envelope<Object> settleTicketed(@PathVariable("orderItemId") UUID orderItemId,
                                    @org.springframework.web.bind.annotation.RequestBody SettleTicketed body);

    record SettleTicketed(java.math.BigDecimal refundAmount) {}

    /** HELD -> RELEASED (idempotent). Pays the supplier share. */
    @PostMapping("/{orderItemId}/release")
    Envelope<EscrowDto> release(@PathVariable("orderItemId") UUID orderItemId);

    /** Read only: what cancelling would do. Policy is the order item's stored snapshot. */
    @PostMapping("/{orderItemId}/cancellation-preview")
    Envelope<CancellationDto> preview(@PathVariable("orderItemId") UUID orderItemId, @org.springframework.web.bind.annotation.RequestBody PolicyDto policy);

    /** FULL_REFUND: HELD -> REFUNDED. NO_REFUND: HELD -> RELEASED to the partner. Idempotent. 422 when already released. */
    @PostMapping("/{orderItemId}/cancel")
    Envelope<CancellationDto> cancel(@PathVariable("orderItemId") UUID orderItemId, @org.springframework.web.bind.annotation.RequestBody PolicyDto policy);

    /** Voucher window ended without a scan: HELD -> RELEASED to the partner. Idempotent. */
    @PostMapping("/{orderItemId}/no-show")
    Envelope<CancellationDto> noShow(@PathVariable("orderItemId") UUID orderItemId);

    record PolicyDto(String policy, Integer freeHoursBefore, java.time.Instant serviceStartAt) {}

    /** payerRefunds (PERSONA-FIXES-CONTRACT.md 12.11): every payer's part of refundAmount of a split order item, else empty. */
    record CancellationDto(UUID orderItemId, String outcome, boolean cancellable, String blockedReason,
                           java.math.BigDecimal chargedAmount, java.math.BigDecimal refundAmount, java.math.BigDecimal supplierAmount,
                           java.math.BigDecimal commissionAmount, String currency, String status,
                           java.util.List<PayerRefundDto> payerRefunds) {
        public CancellationDto(UUID orderItemId, String outcome, boolean cancellable, String blockedReason,
                               java.math.BigDecimal chargedAmount, java.math.BigDecimal refundAmount, java.math.BigDecimal supplierAmount,
                               java.math.BigDecimal commissionAmount, String currency, String status) {
            this(orderItemId, outcome, cancellable, blockedReason, chargedAmount, refundAmount, supplierAmount, commissionAmount,
                    currency, status, java.util.List.of());
        }
    }

    record PayerRefundDto(UUID userId, java.math.BigDecimal amount) {}

    record EscrowDto(UUID orderItemId, java.math.BigDecimal supplierAmount, String currency, String status) {}

    record Envelope<T>(boolean success, T data, String message) {}
}
