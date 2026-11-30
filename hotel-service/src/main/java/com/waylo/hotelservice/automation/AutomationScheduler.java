package com.waylo.hotelservice.automation;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;

/** Daily rolling generation, Europe/Istanbul. Scheduler threads have no TenantContext, so RLS runs in SERVICE mode. */
@Component
public class AutomationScheduler {

    private static final Logger log = LoggerFactory.getLogger(AutomationScheduler.class);

    private final AutomationService service;
    private final boolean enabled;
    private final TaskScheduler taskScheduler;
    private final long startupDelayMs;

    public AutomationScheduler(AutomationService service,
                               @Value("${waylo.automation.enabled:true}") boolean enabled,
                               TaskScheduler taskScheduler,
                               @Value("${waylo.automation.startup-delay-ms:60000}") long startupDelayMs) {
        this.service = service;
        this.enabled = enabled;
        this.taskScheduler = taskScheduler;
        this.startupDelayMs = startupDelayMs;
    }

    /** Catch-up run once after every start (contract 1, D47), off the startup thread. */
    @EventListener(ApplicationReadyEvent.class)
    public void scheduleCatchUp() {
        if (!enabled) {
            return;
        }
        taskScheduler.schedule(this::run, Instant.now().plusMillis(startupDelayMs));
    }

    @Scheduled(cron = "${waylo.automation.cron:0 10 3 * * *}", zone = "Europe/Istanbul")
    public void run() {
        if (!enabled) {
            return;
        }
        try {
            service.applyAllHotels();
        } catch (Exception e) {
            log.error("Hotel automation scheduler failed", e);
        }
    }
}
