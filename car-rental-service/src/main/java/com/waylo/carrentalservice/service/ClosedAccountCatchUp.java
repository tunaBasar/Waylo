package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.ClosedAccountsClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.UUID;

/**
 * D144 2: once a day the accounts closed in the last 30 days are erased again (idempotent). A USER_DELETED missed while
 * this service was down longer than auth-events keeps its records (Kafka default 7 days) is caught this way. No admin.
 */
@Component
public class ClosedAccountCatchUp {

    private static final Logger log = LoggerFactory.getLogger(ClosedAccountCatchUp.class);
    static final int DAYS = 30;

    private final ClosedAccountsClient auth;
    /** Accounts closed before this day are never erased backwards (D144: only with the architect's word). */
    private final java.time.LocalDate eraseFrom;
    private final DriverLicenceService eraser;

public ClosedAccountCatchUp(@org.springframework.beans.factory.annotation.Value("${waylo.closed-accounts.erase-from:2027-01-01}") java.time.LocalDate eraseFrom,
                                ClosedAccountsClient auth, DriverLicenceService eraser) {
        this.eraseFrom = eraseFrom;
        this.auth = auth;
        this.eraser = eraser;
    }

    @Scheduled(cron = "${waylo.closed-accounts.catch-up-cron:0 30 4 * * *}", zone = "Europe/Istanbul")
    public void run() {
        List<UUID> ids;
        try {
            java.time.LocalDate window = java.time.LocalDate.now(java.time.ZoneId.of("Europe/Istanbul")).minusDays(DAYS);
            ids = auth.closed(window.isBefore(eraseFrom) ? eraseFrom : window);
        } catch (RuntimeException e) {
            log.warn("Closed accounts could not be read, catch-up tries again tomorrow: {}", e.getMessage());
            return;
        }
        for (UUID id : ids) {
            try { eraser.deleteForClosedAccount(id); } catch (RuntimeException e) { log.warn("Catch-up of a closed account failed: {}", e.getMessage()); }
        }
        log.info("Closed-account catch-up: {} accounts checked", ids.size());
    }
}
