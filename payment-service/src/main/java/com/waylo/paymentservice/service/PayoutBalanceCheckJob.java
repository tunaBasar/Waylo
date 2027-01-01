package com.waylo.paymentservice.service;

import com.waylo.paymentservice.repository.EscrowItemRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * D136 (Okan 01.01.2027): the flight seller showed 344.163,35 TL of airline money as withdrawable and nothing said so.
 * This check walks every company with released money and reports (log ERROR, one line per company and currency) a
 * withdrawable balance above the company's SUPPLIER_PAYABLE ledger: released (what the balance counts) must equal the
 * ledger credits, the identity of {@link PayoutBalanceService.Raw#reconciles()}. Read only, it never changes money.
 */
@Component
public class PayoutBalanceCheckJob {

    private static final Logger log = LoggerFactory.getLogger(PayoutBalanceCheckJob.class);

    public record Finding(UUID organizationId, String currency, BigDecimal released, BigDecimal ledgerPayable) {}

    private final EscrowItemRepository escrow;
    private final PayoutBalanceService balances;
    private final Clock clock;
    private final com.waylo.paymentservice.repository.LedgerEntryRepository ledger;

    public PayoutBalanceCheckJob(EscrowItemRepository escrow, PayoutBalanceService balances, Clock clock,
                                 com.waylo.paymentservice.repository.LedgerEntryRepository ledger) {
        this.escrow = escrow;
        this.balances = balances;
        this.clock = clock;
        this.ledger = ledger;
    }

    /** D145 follow-up: a finished split must leave nothing on SPLIT_SHARE_PENDING ("Bölüşmede bekleyen"). */
    public record SplitLeftOver(UUID orderId, String currency, BigDecimal pending) {}

    public List<SplitLeftOver> checkSplits() {
        List<SplitLeftOver> out = new ArrayList<>();
        for (Object[] r : ledger.splitPendingLeftOver()) {
            SplitLeftOver f = new SplitLeftOver(UUID.fromString(String.valueOf(r[0])), String.valueOf(r[1]).trim(), new BigDecimal(String.valueOf(r[2])));
            log.error("SPLIT_PENDING_LEFT_OVER order={} currency={} pending={}: the split is over but customer money is still booked as waiting",
                    f.orderId(), f.currency(), f.pending());
            out.add(f);
        }
        return out;
    }

    @Scheduled(fixedDelayString = "${waylo.payments.balance-check.interval-ms:3600000}", initialDelay = 120000)
    public void scheduled() {
        // two independent checks: a failure of the first never skips the second
        try { check(); } catch (RuntimeException e) { log.warn("Payout balance check failed, will retry: {}", e.getMessage()); }
        try { checkSplits(); } catch (RuntimeException e) { log.warn("Split left-over check failed, will retry: {}", e.getMessage()); }
    }

    /** Companies whose withdrawable money (released) is above their SUPPLIER_PAYABLE ledger. */
    public List<Finding> check() {
        Instant now = clock.instant();
        List<Finding> out = new ArrayList<>();
        for (UUID org : escrow.findOrganizationsWithReleased()) {
            for (PayoutBalanceService.Raw r : balances.rawAll(org, now).values()) {
                if (r.released().compareTo(r.ledgerPayable()) > 0) {
                    Finding f = new Finding(org, r.currency(), r.released(), r.ledgerPayable());
                    log.error("PAYOUT_BALANCE_ABOVE_LEDGER organization={} currency={} released={} ledgerSupplierPayable={}: "
                            + "the company could withdraw money it is not owed, check settlement reasons", org, r.currency(),
                            r.released(), r.ledgerPayable());
                    out.add(f);
                }
            }
        }
        return out;
    }
}
