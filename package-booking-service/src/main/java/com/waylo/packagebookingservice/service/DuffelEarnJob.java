package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.event.OrderItemRedeemedEvent;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

/**
 * fox 08.12: a DUFFEL ticket has no voucher to scan, so loyalty points are earned 24 hours after departure: the same
 * ORDER_ITEM_REDEEMED event a voucher scan publishes, on the net amount paid (never the service fee). Hourly (Istanbul),
 * once per item (earn_event_published_at), only for ticketed items of confirmed orders that were not cancelled.
 */
@Component
public class DuffelEarnJob {

    private static final Logger log = LoggerFactory.getLogger(DuffelEarnJob.class);
    static final Duration AFTER_DEPARTURE = Duration.ofHours(24);

    private final OrderItemRepository items;
    private final OrderRepository orders;
    private final OrderEventPublisher events;
    private final Clock clock;

    public DuffelEarnJob(OrderItemRepository items, OrderRepository orders, OrderEventPublisher events, Clock businessClock) {
        this.items = items;
        this.orders = orders;
        this.events = events;
        this.clock = businessClock;
    }

    @Scheduled(cron = "0 5 * * * *", zone = "Europe/Istanbul")
    public void scheduled() {
        try {
            int n = publishDue();
            if (n > 0) log.info("Duffel earn job published {} redeemed event(s)", n);
        } catch (RuntimeException e) {
            log.warn("Duffel earn job failed, will retry next hour: {}", e.getMessage());
        }
    }

    /** Returns how many events were published in this run. */
    @Transactional
    public int publishDue() {
        Instant now = clock.instant();
        int n = 0;
        for (OrderItem item : items.findDuffelItemsToEarn(now.minus(AFTER_DEPARTURE))) {
            Order order = orders.findById(item.getOrderId()).orElse(null);
            if (order == null) continue;
            events.publishOrderItemRedeemed(new OrderItemRedeemedEvent(order.getId(), item.getId(), order.getCustomerId(),
                    item.getCurrency(), VoucherRedemptionService.earnBase(item)));
            item.setEarnEventPublishedAt(now);
            items.save(item);
            n++;
        }
        return n;
    }
}
