package com.waylo.flightservice.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;

/** Daily generation run (contract 1). */
@Component
public class FlightScheduleJob {

    private static final Logger log = LoggerFactory.getLogger(FlightScheduleJob.class);

    private final FlightScheduleGenerator generator;
    private final boolean enabled;
    private final TaskScheduler taskScheduler;
    private final long startupDelayMs;

    public FlightScheduleJob(FlightScheduleGenerator generator,
                             @Value("${waylo.automation.enabled:true}") boolean enabled,
                             TaskScheduler taskScheduler,
                             @Value("${waylo.automation.startup-delay-ms:60000}") long startupDelayMs) {
        this.generator = generator;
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

    @Scheduled(cron = "${waylo.automation.cron:0 30 3 * * *}", zone = "Europe/Istanbul")
    public void run() {
        if (!enabled) {
            return;
        }
        try {
            log.info("Daily flight schedule run: {}", generator.applyAll());
        } catch (RuntimeException ex) {
            log.error("Daily flight schedule run failed", ex);
        }
    }
}
