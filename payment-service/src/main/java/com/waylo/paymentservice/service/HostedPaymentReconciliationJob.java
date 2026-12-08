package com.waylo.paymentservice.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.UUID;

/**
 * IYZICO-CONTRACT.md 3.4, the hosted part of payment reconciliation (runs next to {@link PaymentReconciliationJob} on the
 * same Clock): OPEN checkout sessions older than 2 minutes, which includes every PROCESSING intent's session, are retrieved
 * and completed by the same {@link CheckoutService#complete} as the callback; sessions past expires_at become EXPIRED there.
 * This replaces webhooks while there is no domain and covers a customer who closes the browser after paying.
 */
@Component
public class HostedPaymentReconciliationJob {

    private static final Logger log = LoggerFactory.getLogger(HostedPaymentReconciliationJob.class);

    private final CheckoutService checkout;
    private final Clock clock;
    private final Duration minAge;
    private final int batchSize;

    public HostedPaymentReconciliationJob(CheckoutService checkout, Clock clock,
                                          @Value("${waylo.payments.reconciliation.hosted-min-age-seconds:120}") long minAgeSeconds,
                                          @Value("${waylo.payments.reconciliation.batch-size:50}") int batchSize) {
        this.checkout = checkout;
        this.clock = clock;
        this.minAge = Duration.ofSeconds(minAgeSeconds);
        this.batchSize = batchSize;
    }

    @Scheduled(fixedDelayString = "${waylo.payments.reconciliation.interval-ms:60000}", initialDelay = 50000)
    public void scheduled() {
        try {
            int n = reconcile();
            if (n > 0) log.info("Hosted payment reconciliation looked at {} session(s)", n);
        } catch (RuntimeException e) {
            log.warn("Hosted payment reconciliation failed, will retry: {}", e.getClass().getSimpleName());
        }
    }

    /** Returns the number of sessions looked at; each completes in its own transaction. */
    public int reconcile() {
        int n = 0;
        for (UUID id : checkout.openSessionsBefore(clock.instant().minus(minAge), batchSize)) {
            try {
                checkout.complete(id);
                n++;
            } catch (RuntimeException e) {
                log.warn("Completing checkout session {} failed, will retry: {}", id, e.getClass().getSimpleName());
            }
        }
        return n;
    }
}
