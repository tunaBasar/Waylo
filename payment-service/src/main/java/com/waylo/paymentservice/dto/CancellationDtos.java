package com.waylo.paymentservice.dto;

import com.waylo.paymentservice.domain.CancellationPolicy;
import com.waylo.paymentservice.domain.EscrowStatus;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public final class CancellationDtos {
    private CancellationDtos() {}

    /** Policy snapshot of the order item, sent by package-booking-service. */
    public record PolicyRequest(@NotNull CancellationPolicy policy, Integer freeHoursBefore, Instant serviceStartAt) {}

    /** outcome: REFUND | NO_REFUND | OPEN_TICKET (bus, BUS-COMPLIANCE 5.2: chargedAmount is the coupon value). refundAmount is the charged net amount on REFUND, else 0. */
    public record CancellationResult(UUID orderItemId, String outcome, boolean cancellable, String blockedReason,
                                     BigDecimal chargedAmount, BigDecimal refundAmount, BigDecimal supplierAmount,
                                     BigDecimal commissionAmount, String currency, EscrowStatus status,
                                     java.util.List<PayerRefund> payerRefunds) {
        public CancellationResult(UUID orderItemId, String outcome, boolean cancellable, String blockedReason,
                                  BigDecimal chargedAmount, BigDecimal refundAmount, BigDecimal supplierAmount,
                                  BigDecimal commissionAmount, String currency, EscrowStatus status) {
            this(orderItemId, outcome, cancellable, blockedReason, chargedAmount, refundAmount, supplierAmount, commissionAmount,
                    currency, status, java.util.List.of());
        }

        public CancellationResult withPayerRefunds(java.util.List<PayerRefund> payers) {
            return new CancellationResult(orderItemId, outcome, cancellable, blockedReason, chargedAmount, refundAmount,
                    supplierAmount, commissionAmount, currency, status, payers);
        }
    }

    /**
     * PERSONA-FIXES-CONTRACT.md 12.11: one payer's part of the refund of a split order item (stored allocation rows, else
     * pro rata to the captured shares). Empty list for a single payer order or no refund.
     */
    public record PayerRefund(UUID userId, BigDecimal amount) {}
}
