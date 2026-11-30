package com.waylo.busservice.config;

import com.waylo.busservice.dto.BusDtos.ScheduleSummary;
import com.waylo.busservice.service.ScheduleRunner;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;

/** Daily generation of weekly timetables (SERVICE mode: scheduler threads have no tenant context). */
@Component
@ConditionalOnProperty(name = "waylo.automation.enabled", havingValue = "true", matchIfMissing = true)
public class ScheduleAutomation {

    private static final Logger log = LoggerFactory.getLogger(ScheduleAutomation.class);

    private final ScheduleRunner runner;

    private final TaskScheduler taskScheduler;
    private final long startupDelayMs;

    public ScheduleAutomation(ScheduleRunner runner,
                              TaskScheduler taskScheduler,
                              @Value("${waylo.automation.startup-delay-ms:60000}") long startupDelayMs) {
        this.runner = runner;
        this.taskScheduler = taskScheduler;
        this.startupDelayMs = startupDelayMs;
    }

    /** Catch-up run once after every start (contract 1, D47), off the startup thread. The bean exists only when automation is enabled. */
    @EventListener(ApplicationReadyEvent.class)
    public void scheduleCatchUp() {
        taskScheduler.schedule(this::run, Instant.now().plusMillis(startupDelayMs));
    }

    @Scheduled(cron = "${waylo.automation.cron:0 20 3 * * *}", zone = "Europe/Istanbul")
    public void run() {
        try {
            ScheduleSummary s = runner.applyAll(null);
            log.info("Trip schedules applied: {}", s);
        } catch (Exception ex) {
            log.error("Trip schedule run failed", ex);
        }
    }
}
