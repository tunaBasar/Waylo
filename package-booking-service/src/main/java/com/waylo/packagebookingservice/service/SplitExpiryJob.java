package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.repository.OrderSplitRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Expires OPEN splits past their deadline (SPLIT-BILL-CONTRACT.md section 2), like {@link PendingOrderExpiryJob}: each split
 * in its own transaction via {@link SplitService#expireIfDue} (skip locked, re-checked, idempotent). Order cancelled, holds
 * released, every paid share refunded, SPLIT_EXPIRED published. A failure (payment-service down) is retried next run.
 */
@Component
public class SplitExpiryJob {

    private static final Logger log = LoggerFactory.getLogger(SplitExpiryJob.class);

    private final OrderSplitRepository splitRepository;
    private final SplitService splitService;
    private final Clock clock;
    private final int batchSize;

    public SplitExpiryJob(OrderSplitRepository splitRepository, SplitService splitService, Clock businessClock,
                          @Value("${waylo.split.expiry.batch-size:100}") int batchSize) {
        this.splitRepository = splitRepository;
        this.splitService = splitService;
        this.clock = businessClock;
        this.batchSize = batchSize;
    }

    @Scheduled(fixedDelayString = "${waylo.split.expiry.interval-ms:30000}", initialDelay = 30000)
    public void scheduled() {
        try {
            int n = expireDue();
            if (n > 0) log.info("Split expiry job expired {} split(s)", n);
        } catch (RuntimeException e) {
            log.warn("Split expiry job failed, will retry: {}", e.getMessage());
        }
    }

    public int expireDue() {
        Instant now = clock.instant();
        List<UUID> ids = splitRepository.findOverdueOpenIds(now, PageRequest.of(0, batchSize));
        int done = 0;
        for (UUID id : ids) {
            try {
                if (splitService.expireIfDue(id, now)) done++;
            } catch (RuntimeException e) {
                log.warn("Expiring split of order {} failed, will retry: {}", id, e.getMessage());
            }
        }
        return done;
    }
}
