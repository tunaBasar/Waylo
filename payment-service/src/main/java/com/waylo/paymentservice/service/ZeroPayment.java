package com.waylo.paymentservice.service;

import com.waylo.paymentservice.provider.PaymentProvider;

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;

/**
 * BUS-COMPLIANCE-CONTRACT.md 10.2: an order whose payable amount is 0 (an open-ticket coupon, possibly with points, covers
 * the whole price) confirms without a card payment. Its intent gets a synthetic provider payment id with the {@link #PREFIX};
 * every later provider call for such a payment (release, refund, cancel) is skipped because no money moved at the provider.
 * Escrow and ledger still run (legs of 0 are not written), so the order lifecycle stays the same.
 */
public final class ZeroPayment {

    public static final String PREFIX = "ZERO-";

    private ZeroPayment() { }

    public static boolean isZero(BigDecimal amount) {
        return amount != null && amount.signum() == 0;
    }

    public static boolean isZeroPayment(String providerPaymentId) {
        return providerPaymentId != null && providerPaymentId.startsWith(PREFIX);
    }

    public static PaymentProvider.AuthorizeResult authorized(UUID intentId) {
        return PaymentProvider.AuthorizeResult.ok(PREFIX + intentId, Map.of());
    }

    public static void releaseItem(PaymentProvider provider, PaymentProvider.ReleaseRequest request) {
        if (!isZeroPayment(request.providerPaymentId())) provider.releaseItem(request);
    }

    public static void refundItem(PaymentProvider provider, PaymentProvider.RefundRequest request) {
        if (!isZeroPayment(request.providerPaymentId())) provider.refundItem(request);
    }

    public static void cancel(PaymentProvider provider, String providerPaymentId) {
        if (!isZeroPayment(providerPaymentId)) provider.cancel(providerPaymentId);
    }
}
