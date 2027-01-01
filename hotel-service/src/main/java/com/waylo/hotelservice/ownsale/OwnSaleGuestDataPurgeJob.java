package com.waylo.hotelservice.ownsale;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;

/**
 * D133 (HOTEL-ARRIVALS-CONTRACT): the guest name, phone and note of a hotel's own sale are kept 30 days after check-out,
 * then cleared; the booking itself (dates, rooms, persons, source) stays for the reports. Same period as the group
 * passenger lists. Runs nightly; idempotent.
 */
@Component
public class OwnSaleGuestDataPurgeJob {

    static final int KEEP_DAYS_AFTER_CHECKOUT = 30;
    private static final Logger log = LoggerFactory.getLogger(OwnSaleGuestDataPurgeJob.class);

    private final OwnSaleRepository repository;
    private final Clock clock;

    public OwnSaleGuestDataPurgeJob(OwnSaleRepository repository, Clock clock) {
        this.repository = repository;
        this.clock = clock;
    }

    @Scheduled(cron = "${waylo.own-sales.purge-cron:0 30 3 * * *}", zone = "Europe/Istanbul")
    @Transactional
    public int run() {
        int n = repository.clearGuestData(LocalDate.now(clock).minusDays(KEEP_DAYS_AFTER_CHECKOUT), Instant.now(clock));
        if (n > 0) log.info("Cleared guest data of {} own sales", n);
        return n;
    }
}
