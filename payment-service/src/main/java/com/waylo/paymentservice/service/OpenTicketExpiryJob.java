package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.OpenTicketClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * BUS-COMPLIANCE-CONTRACT.md 10.2: once a day (03:20 Istanbul) the liability of every expired unused open-ticket coupon
 * becomes platform income (DR OPEN_TICKET_LIABILITY, CR OPEN_TICKET_INCOME on the coupon's source order). Idempotent:
 * a source order whose liability is already 0 books nothing, so reruns and overlapping instances are harmless.
 * pricing-service down: logged, the next run catches up.
 */
@Component
public class OpenTicketExpiryJob {

    private static final Logger log = LoggerFactory.getLogger(OpenTicketExpiryJob.class);

    private final OpenTicketClient openTickets;
    private final LedgerService ledger;
    private final TransactionTemplate tx;

    public OpenTicketExpiryJob(OpenTicketClient openTickets, LedgerService ledger, PlatformTransactionManager txManager) {
        this.openTickets = openTickets;
        this.ledger = ledger;
        this.tx = new TransactionTemplate(txManager);
    }

    @Scheduled(cron = "${waylo.payments.open-ticket-expiry.cron:0 20 3 * * *}", zone = "Europe/Istanbul")
    public void scheduled() {
        try {
            run();
        } catch (RuntimeException e) {
            log.warn("Open ticket expiry run failed, next run catches up: {}", e.getMessage());
        }
    }

    /** Returns the total moved to income in this run. */
    public BigDecimal run() {
        BigDecimal total = BigDecimal.ZERO;
        for (OpenTicketClient.OpenTicket t : openTickets.expired()) {
            if (t.used() || t.sourceOrderId() == null) continue;
            BigDecimal moved;
            try {
                moved = tx.execute(s -> ledger.recordOpenTicketExpiry(t.sourceOrderId(),
                        t.currency() == null ? "TRY" : t.currency(), UUID.nameUUIDFromBytes(("expiry:" + t.sourceOrderId()).getBytes())));
            } catch (RuntimeException e) {
                // s2-3 class (hog 01.01): one bad ticket never stops the others
                log.warn("Open ticket {} of order {} not moved, next run tries again: {}", t.code(), t.sourceOrderId(), e.getMessage());
                continue;
            }
            if (moved != null && moved.signum() > 0) {
                log.info("Open ticket {} of order {} expired unused: {} moved to income", t.code(), t.sourceOrderId(), moved);
                total = total.add(moved);
            }
        }
        return total;
    }
}
