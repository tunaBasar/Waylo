package com.waylo.crmservice.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * LOYALTY-CONTRACT.md 3.4: a HOLD with neither COMMIT nor RELEASE older than waylo.crm.loyalty.hold-ttl-minutes (longer
 * than any pending order hold) goes back to the customer. Each release runs in its own ledger transaction.
 */
@Component
public class LoyaltyHoldSweeper {

    private static final Logger log = LoggerFactory.getLogger(LoyaltyHoldSweeper.class);

    private final LoyaltyLedger ledger;

    public LoyaltyHoldSweeper(LoyaltyLedger ledger) {
        this.ledger = ledger;
    }

    @Scheduled(fixedDelayString = "${waylo.crm.loyalty.hold-sweep-ms:300000}", initialDelayString = "${waylo.crm.loyalty.hold-sweep-ms:300000}")
    public void sweep() {
        for (UUID orderId : ledger.staleHoldOrders()) {
            try {
                ledger.release(orderId).ifPresent(e -> log.info("Stale loyalty hold of order {} released: {} points", orderId, e.points()));
            } catch (RuntimeException ex) {
                log.warn("Stale loyalty hold of order {} not released: {}", orderId, ex.getMessage());
            }
        }
    }
}
