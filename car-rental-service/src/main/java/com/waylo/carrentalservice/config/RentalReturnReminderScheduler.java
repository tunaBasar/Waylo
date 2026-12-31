package com.waylo.carrentalservice.config;

import com.waylo.carrentalservice.service.RentalReturnService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** DECISIONS-3112 1.6: hourly check, each overdue rental mails its company at most once a day and at most 5 times. */
@Component
public class RentalReturnReminderScheduler {

    private static final Logger log = LoggerFactory.getLogger(RentalReturnReminderScheduler.class);

    private final RentalReturnService returns;

    public RentalReturnReminderScheduler(RentalReturnService returns) { this.returns = returns; }

    @Scheduled(cron = "${waylo.car.return-reminder-cron:0 15 * * * *}", zone = "Europe/Istanbul")
    public void remind() {
        try {
            int n = returns.remindOverdue();
            if (n > 0) log.info("Sent {} return reminder(s)", n);
        } catch (Exception ex) {
            log.error("Return reminder run failed", ex);
        }
    }
}
