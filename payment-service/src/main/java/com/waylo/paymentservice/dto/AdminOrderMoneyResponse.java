package com.waylo.paymentservice.dto;

import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
import com.waylo.paymentservice.domain.Vertical;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * PERSONA-FIXES-CONTRACT 10.2: one order's money in one answer (ADMIN). Totals are computed on the server from
 * escrow_items and payment_intents, the service fee and the refunds outside an escrow item from the order's ledger.
 * {@code balanced}: collected = refunded + commission + withholding + supplierShare + serviceFee + stillHeld + openTicket
 * + supplierSettlement - platformDiscount; {@code difference} is collected minus that sum.
 */
public record AdminOrderMoneyResponse(UUID orderId, String currency, List<Payment> payments, List<Item> items, Totals totals,
                                      boolean balanced, BigDecimal difference, List<LedgerResponse.Entry> ledger) {

    public record Payment(UUID intentId, UUID payerId, boolean split, String provider, PaymentIntentStatus status,
                          BigDecimal amount, BigDecimal serviceFeeAmount, BigDecimal refundedAmount, String currency,
                          Instant createdAt, Instant updatedAt) {}

    public record Item(UUID orderItemId, UUID paymentIntentId, Vertical vertical, UUID supplierOrganizationId, BigDecimal gross,
                       BigDecimal charged, BigDecimal commissionRate, BigDecimal commissionAmount, BigDecimal withholdingTaxAmount,
                       BigDecimal supplierAmount, EscrowStatus escrowStatus, String settlementReason, Instant heldAt,
                       Instant releasedAt, Instant refundedAt,
                       /** D136 3: the amount without VAT and accommodation tax the withholding is computed from (null when none) */
                       BigDecimal withholdingBase, BigDecimal withholdingRate) {}

    public record Totals(BigDecimal collected, BigDecimal refunded, BigDecimal commission, BigDecimal withholding,
                         BigDecimal supplierShare, BigDecimal serviceFee, BigDecimal stillHeld, BigDecimal openTicket,
                         BigDecimal supplierSettlement, BigDecimal platformDiscount,
                         /** D145 follow-up: "Bölüşmede bekleyen", paid shares of a split not funded yet (never a company's money) */
                         BigDecimal splitPending) {}
}
