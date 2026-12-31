package com.waylo.carrentalservice.config;

import com.waylo.carrentalservice.service.LicenceWaitService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.UUID;

/** DECISIONS-3112 2.3: cancels rentals whose licence is still not approved 24 h before pickup, one transaction each. */
@Component
public class LicenceDeadlineScheduler {

    private static final Logger log = LoggerFactory.getLogger(LicenceDeadlineScheduler.class);

    private final LicenceWaitService waits;

    public LicenceDeadlineScheduler(LicenceWaitService waits) { this.waits = waits; }

    @Scheduled(fixedRateString = "${waylo.car.licence-deadline-interval-ms:60000}")
    public void run() {
        int n = 0;
        for (UUID id : waits.overdue()) {
            try {
                if (waits.cancelAtDeadline(id)) n++;
            } catch (Exception ex) {
                log.error("Licence deadline cancel failed for rental {}", id, ex);
            }
        }
        if (n > 0) log.info("Cancelled {} car rentals at the licence deadline", n);
    }
}
