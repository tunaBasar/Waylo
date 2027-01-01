package com.waylo.packagebookingservice.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * SHORT-CODE-CONTRACT 1: vouchers from before V55 get their short-code hash here (the secret is needed, so the migration
 * cannot). Batches of 500 every minute until none is left; afterwards one cheap indexed query a minute.
 */
@Component
public class ShortCodeBackfill {

    private static final Logger log = LoggerFactory.getLogger(ShortCodeBackfill.class);
    private final VoucherService vouchers;

    public ShortCodeBackfill(VoucherService vouchers) { this.vouchers = vouchers; }

    @Scheduled(fixedDelayString = "${waylo.voucher.short-backfill-interval-ms:60000}", initialDelay = 20000)
    public void run() {
        try {
            int n = vouchers.backfillShortHashes(500);
            if (n > 0) log.info("Short-code backfill filled {} voucher(s)", n);
        } catch (RuntimeException e) {
            log.warn("Short-code backfill failed, will retry: {}", e.getMessage());
        }
    }
}
