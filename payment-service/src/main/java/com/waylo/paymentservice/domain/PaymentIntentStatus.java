package com.waylo.paymentservice.domain;

/**
 * REQUIRES_PAYMENT -> AUTHORIZED (captured into escrow) -> PARTIALLY_RELEASED -> RELEASED
 *                                                       -> PARTIALLY_REFUNDED / REFUNDED
 * REQUIRES_PAYMENT -> FAILED (card declined, may be retried via the intent endpoint) | CANCELLED (terminal).
 * REQUIRES_PAYMENT -> PROCESSING (hosted payment taken, provider fraud review pending; reconciliation completes it).
 */
public enum PaymentIntentStatus {
    REQUIRES_PAYMENT, PROCESSING, AUTHORIZED, PARTIALLY_RELEASED, RELEASED, REFUNDED, PARTIALLY_REFUNDED, FAILED, CANCELLED
}
