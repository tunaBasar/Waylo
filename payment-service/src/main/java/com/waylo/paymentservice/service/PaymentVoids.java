package com.waylo.paymentservice.service;

import com.waylo.paymentservice.provider.PaymentProvider;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

/**
 * IYZICO-CONTRACT.md 4.4: a whole payment goes back with the provider's cancel on the day it was taken (Turkey time, iyzico
 * cancels only the same day and leaves no statement entry), afterwards as a refund of every item ref. Pure, static.
 */
public final class PaymentVoids {

    static final ZoneId TURKEY = ZoneId.of("Europe/Istanbul");

    private PaymentVoids() {}

    public static boolean sameTurkishDay(Instant paidAt, Instant now) {
        return paidAt == null || LocalDate.ofInstant(paidAt, TURKEY).equals(LocalDate.ofInstant(now, TURKEY));
    }

    /** items: one refund per provider item ref (amount = its charged part); empty -> cancel only. */
    public static void voidPayment(PaymentProvider provider, String providerPaymentId, Instant paidAt,
                                   List<PaymentProvider.RefundRequest> items, Clock clock) {
        if (items.isEmpty() || sameTurkishDay(paidAt, clock.instant())) {
            ZeroPayment.cancel(provider, providerPaymentId);
            return;
        }
        for (PaymentProvider.RefundRequest r : items) ZeroPayment.refundItem(provider, r);
    }
}
