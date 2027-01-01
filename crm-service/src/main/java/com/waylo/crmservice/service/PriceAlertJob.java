package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.PriceAlert;
import com.waylo.crmservice.event.OutboxWriter;
import com.waylo.crmservice.event.PriceAlertEvent;
import com.waylo.crmservice.repository.PriceAlertRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;

/**
 * Price alert checking job (SEARCH-DISCOVERY-CONTRACT.md section 18.2). Each alert is checked outside a transaction
 * (HTTP call), then its new state and a possible PRICE_DROPPED outbox event are written in one short transaction.
 */
@Component
public class PriceAlertJob {

    private static final Logger log = LoggerFactory.getLogger(PriceAlertJob.class);
    static final String TOPIC = "price-alert-events";
    static final int BATCH = 200;
    static final BigDecimal MIN_DROP = new BigDecimal("25.00");
    static final BigDecimal DROP_RATE = new BigDecimal("0.05");
    /** D130: a hotel alert is checked at most once a day. */
    static final java.time.Duration HOTEL_EVERY = java.time.Duration.ofHours(24);

    public enum Outcome { EXPIRED, SKIPPED, CLIENT_ERROR, CHECKED, BASELINE, DROPPED }

    /** Outcome of one check; event is non-null only for DROPPED. The alert passed in is already updated. */
    public record CheckResult(Outcome outcome, PriceAlertEvent event) {}

    private final PriceAlertRepository alerts;
    private final FareLookup fares;
    private final OutboxWriter outbox;
    private final TransactionTemplate tx;

    public PriceAlertJob(PriceAlertRepository alerts, FareLookup fares, OutboxWriter outbox, TransactionTemplate tx) {
        this.alerts = alerts;
        this.fares = fares;
        this.outbox = outbox;
        this.tx = tx;
    }

    @Scheduled(fixedDelayString = "${waylo.price-alerts.check-ms:1800000}",
               initialDelayString = "${waylo.price-alerts.initial-delay-ms:120000}")
    public void run() {
        LocalDate today = LocalDate.now(PriceAlertService.ISTANBUL);
        Instant started = Instant.now();
        // D130: a hotel alert is checked at most once a day; its prices come in one call per distinct stay (batch)
        List<PriceAlert> due = alerts.findDue(PriceAlert.Status.ACTIVE, PageRequest.of(0, BATCH)).stream()
                .filter(a -> a.getVertical() != PriceAlert.Vertical.HOTEL || a.getLastCheckedAt() == null
                        || a.getLastCheckedAt().isBefore(started.minus(HOTEL_EVERY)))
                .toList();
        java.util.Map<FareLookup.Stay, java.util.List<com.waylo.crmservice.client.HotelStayPriceClient.StayPrice>> stays = new java.util.HashMap<>();
        for (PriceAlert a : due) {
            if (a.getVertical() == PriceAlert.Vertical.HOTEL && !a.getTravelDate().isBefore(today)) {
                FareLookup.Stay key = FareLookup.Stay.of(a);
                if (!stays.containsKey(key)) stays.put(key, fares.hotelPrices(key));
            }
        }
        int drops = 0;
        for (PriceAlert a : due) {
            try {
                CheckResult r = a.getVertical() == PriceAlert.Vertical.HOTEL
                        ? check(a, today, Instant.now(), FareLookup.pick(a, stays.get(FareLookup.Stay.of(a))))
                        : check(a, today, Instant.now());
                if (r.outcome() == Outcome.SKIPPED) continue;
                tx.executeWithoutResult(s -> {
                    // Deleted by the customer meanwhile: do not re-insert it through save().
                    if (!alerts.existsById(a.getId())) return;
                    alerts.save(a);
                    if (r.event() != null) {
                        outbox.write("PRICE_ALERT", a.getId().toString(), TOPIC, a.getCustomerId().toString(), r.event());
                    }
                });
                if (r.event() != null) drops++;
            } catch (RuntimeException e) {
                log.warn("Price alert {} check failed: {}", a.getId(), e.getMessage());
            }
        }
        if (!due.isEmpty()) log.info("Price alerts checked: {}, drops: {}", due.size(), drops);
    }

    /** Checks one alert and updates it in memory (nothing is saved here). */
    public CheckResult check(PriceAlert a, LocalDate today, Instant now) {
        if (a.getTravelDate().isBefore(today)) return check(a, today, now, null);
        return check(a, today, now, fares.current(a.getVertical(), a.getOrigin(), a.getDestination(), a.getTravelDate(), a.getAdults()));
    }

    /** The same with the current quote already known (hotel alerts get theirs from the batch of their stay). */
    public CheckResult check(PriceAlert a, LocalDate today, Instant now, FareLookup.Quote q) {
        if (a.getTravelDate().isBefore(today)) {
            a.setStatus(PriceAlert.Status.EXPIRED);
            a.setUpdatedAt(now);
            return new CheckResult(Outcome.EXPIRED, null);
        }
        if (q.kind() == FareLookup.Kind.UNAVAILABLE) {
            // 5xx / timeout: untouched, so it stays at the front of the queue for the next run.
            return new CheckResult(Outcome.SKIPPED, null);
        }
        a.setLastCheckedAt(now);
        a.setUpdatedAt(now);
        if (q.kind() == FareLookup.Kind.CLIENT_ERROR) {
            return new CheckResult(Outcome.CLIENT_ERROR, null);
        }
        BigDecimal price = q.minPrice();
        a.setLastPrice(price);
        if (price == null) return new CheckResult(Outcome.CHECKED, null);
        if (a.getCurrency() == null) a.setCurrency(q.currency());
        if (a.getBaselinePrice() == null) {
            a.setBaselinePrice(price);
            return new CheckResult(Outcome.BASELINE, null);
        }
        // A price in another currency is not comparable with the reference.
        if (q.currency() != null && !Objects.equals(q.currency(), a.getCurrency())) {
            return new CheckResult(Outcome.CHECKED, null);
        }
        BigDecimal reference = a.getLastNotifiedPrice() != null ? a.getLastNotifiedPrice() : a.getBaselinePrice();
        // D130: a wished total is reached once it is at or below it (and lower than the last notice)
        boolean wished = a.getWishedPrice() != null && price.compareTo(a.getWishedPrice()) <= 0
                && (a.getLastNotifiedPrice() == null || price.compareTo(a.getLastNotifiedPrice()) < 0);
        if (wished || price.compareTo(threshold(reference)) <= 0) {
            a.setLastNotifiedPrice(price);
            PriceAlertEvent e = new PriceAlertEvent(a.getCustomerId(), a.getId(), a.getVertical().name(), a.getOrigin(),
                    a.getDestination(), a.getTravelDate(), a.getAdults(), reference.setScale(2, RoundingMode.HALF_UP),
                    price, a.getCurrency());
            e.setOccurredAt(now);
            if (a.getVertical() == PriceAlert.Vertical.HOTEL) {
                e.setHotelId(a.getHotelId());
                e.setCheckOut(a.getCheckOut());
                e.setRooms(a.getRooms());
                e.setChildrenAges(a.getChildrenAges());
                e.setWishedPrice(a.getWishedPrice());
            }
            return new CheckResult(Outcome.DROPPED, e);
        }
        return new CheckResult(Outcome.CHECKED, null);
    }

    /** reference - max(reference x 5 %, 25.00), scale 2. */
    static BigDecimal threshold(BigDecimal reference) {
        BigDecimal pct = reference.multiply(DROP_RATE).setScale(2, RoundingMode.HALF_UP);
        return reference.subtract(pct.max(MIN_DROP)).setScale(2, RoundingMode.HALF_UP);
    }
}
