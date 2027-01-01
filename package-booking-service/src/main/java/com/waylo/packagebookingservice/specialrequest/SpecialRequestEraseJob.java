package com.waylo.packagebookingservice.specialrequest;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

/**
 * SPECIAL-REQUESTS-CONTRACT.md 5 (KVKK): erases text, note and names 30 days after the service ended, and those of
 * orders that were cancelled, failed or expired. The row (status, times) stays for the company's history.
 */
@Component
public class SpecialRequestEraseJob {

    private static final Logger log = LoggerFactory.getLogger(SpecialRequestEraseJob.class);
    private static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");
    static final int DAYS_AFTER_SERVICE = 30;

    private final SpecialRequestRepository requests;
    private final GuestNameChangeRepository nameChanges;

    public SpecialRequestEraseJob(SpecialRequestRepository requests, GuestNameChangeRepository nameChanges) {
        this.requests = requests;
        this.nameChanges = nameChanges;
    }

    @Scheduled(cron = "0 35 3 * * *", zone = "Europe/Istanbul")
    @Transactional
    public void run() {
        LocalDate cutDay = LocalDate.now(ISTANBUL).minusDays(DAYS_AFTER_SERVICE);
        LocalDateTime cutTime = cutDay.atStartOfDay();
        List<UUID> ids = new java.util.ArrayList<>();
        requests.findEnded(cutDay, cutTime, PageRequest.of(0, 1000)).forEach(r -> ids.add(r.orderItemId));
        requests.findOfClosedOrders(PageRequest.of(0, 1000)).forEach(r -> ids.add(r.orderItemId));
        if (!ids.isEmpty()) {
            int n = requests.erase(ids, Instant.now());
            nameChanges.deleteForItems(ids);
            log.info("Special requests erased: {}", n);
        }
    }
}
