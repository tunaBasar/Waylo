package com.waylo.paymentservice.service;

import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.provider.ProviderException;
import com.waylo.paymentservice.provider.iyzico.IyzicoPaymentProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * IYZICO-CONTRACT.md 4.3: refund of an item that was already RELEASED (approved). iyzico: take the approval back
 * (disapprove), then refund. When iyzico refuses because the money already left for the sub-merchant, the caller marks the
 * item REFUND_NEEDS_ADMIN ("İade iyzico panelinden yapılmalı"); nothing fails silently. Other providers: a plain refund.
 */
public final class ReleasedRefunds {

    private static final Logger log = LoggerFactory.getLogger(ReleasedRefunds.class);

    private ReleasedRefunds() {}

    /** True when the provider refunded; false when it refused (answered error) and an admin has to refund by hand. */
    public static boolean refund(PaymentProvider provider, PaymentProvider.RefundRequest request) {
        if (!(provider instanceof IyzicoPaymentProvider iyzico)) {
            ZeroPayment.refundItem(provider, request);
            return true;
        }
        try {
            iyzico.disapproveItem(request.providerItemRef());
            iyzico.refundItem(request);
            return true;
        } catch (ProviderException e) {
            if (e.unavailable()) throw e;
            log.warn("iyzico refused the refund of released item ref (code {}): needs an admin", e.getCode());
            return false;
        }
    }
}
