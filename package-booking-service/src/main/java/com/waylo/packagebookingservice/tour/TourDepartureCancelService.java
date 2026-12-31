package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.exception.SplitException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.service.CarLicenceRefundService;
import com.waylo.packagebookingservice.service.OrderService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 8.4: the agency cancels a departure (also when the minimum is not reached).
 * <ul>
 *   <li>The request locks the departure row, refuses when a voucher of it is already scanned (the agency got that money),
 *   marks it CANCELLED (no new place, no new confirm) and works on the holds for about {@link #REQUEST_BUDGET}.</li>
 *   <li>An unpaid hold is released HELD-only; when a payment confirmed it first (0 rows) it is read again and refunded.</li>
 *   <li>A paid hold is refunded in full on the seller path ({@link OrderService#agencyCancelTour}, the bus trip cancel
 *   path); its places go back only once every TOUR item of it has an outcome.</li>
 *   <li>{@link #refundJob} repeats the same idempotent step for every CONFIRMED hold of a CANCELLED departure, with the
 *   growing pause of {@link CarLicenceRefundService#pause}; only 409 and 422 (and our own business answers) are final.</li>
 * </ul>
 */
@Service
public class TourDepartureCancelService {

    public record Result(TourDtos.Departure departure, int refundedHolds, int releasedHolds, int failedHolds,
                         int refundsRunning) { }

    enum Step { RELEASED, REFUNDED, NOTHING, RETRY, FINAL }

    static final Duration REQUEST_BUDGET = Duration.ofSeconds(20);
    static final String SCANNED_TEXT = "Bu kalkışta okutulmuş bilet var. İptal için Waylo'ya yazın.";

    private static final Logger log = LoggerFactory.getLogger(TourDepartureCancelService.class);

    private final TourService tourService;
    private final TourRepository tours;
    private final TourDepartureRepository departures;
    private final TourHoldRepository holds;
    private final TourHoldService holdService;
    private final OrderService orderService;
    private final OrderItemRepository items;
    private final TransactionTemplate tx;
    private final Clock clock;

    public TourDepartureCancelService(TourService tourService, TourRepository tours, TourDepartureRepository departures,
                                      TourHoldRepository holds, TourHoldService holdService, OrderService orderService,
                                      OrderItemRepository items, PlatformTransactionManager txManager, Clock clock) {
        this.tourService = tourService;
        this.tours = tours;
        this.departures = departures;
        this.holds = holds;
        this.holdService = holdService;
        this.orderService = orderService;
        this.items = items;
        this.tx = new TransactionTemplate(txManager);
        this.clock = clock;
    }

    public Result cancel(UUID userId, UUID orgId, UUID tourId, UUID departureId, String reason) {
        tourService.requireTourManage(userId, orgId);
        String r = reason == null ? "" : reason.trim();
        if (r.length() < 5 || r.length() > 500) throw TourException.invalid("reason", "Reason must be 5 to 500 characters");
        tx.executeWithoutResult(s -> {
            tourService.ownedBy(orgId, tourId);
            TourDeparture d = tourService.lockedDepartureOf(tourId, departureId);
            if (d.state == TourDeparture.State.CANCELLED) return; // a repeat works on what is left
            if (!TourService.startOf(d).isAfter(Instant.now(clock))) {
                throw TourException.state("A departure that has started cannot be cancelled");
            }
            if (items.countScannedTourVouchersOfDeparture(departureId) > 0) {
                throw new TourException(409, "TOUR_VOUCHER_SCANNED", SCANNED_TEXT);
            }
            d.state = TourDeparture.State.CANCELLED;
            d.cancelReason = r;
            d.cancelledAt = Instant.now(clock);
            d.updatedAt = d.cancelledAt;
            departures.save(d);
        });
        Instant until = Instant.now(clock).plus(REQUEST_BUDGET);
        int refunded = 0, released = 0, failed = 0;
        for (TourHold h : holds.findByDepartureIdAndStatusIn(departureId, List.of(TourHold.Status.HELD, TourHold.Status.CONFIRMED))) {
            if (!Instant.now(clock).isBefore(until)) break; // the refund job does the rest
            switch (process(h.id)) {
                case REFUNDED -> refunded++;
                case RELEASED -> released++;
                case RETRY, FINAL -> failed++;
                case NOTHING -> { }
            }
        }
        TourDeparture after = departures.findById(departureId).orElseThrow();
        Tour tour = tours.findById(tourId).orElseThrow();
        int running = (int) holds.countRefundsRunning(departureId);
        return new Result(TourService.departure(after, (int) holds.soldPlaces(departureId), tour.freeCancelDays, running),
                refunded, released, failed, running);
    }

    @Scheduled(fixedDelayString = "${waylo.tour.refund-job-interval-ms:60000}", initialDelay = 60000)
    public void refundJob() {
        try {
            for (UUID id : holds.findRefundDue(Instant.now(clock), 50)) process(id);
        } catch (RuntimeException e) {
            log.warn("Tour refund job failed, will retry: {}", e.getMessage());
        }
    }

    /** One idempotent step for one hold of a CANCELLED departure. Never throws. */
    Step process(UUID holdId) {
        try {
            TourHold h = holds.findById(holdId).orElse(null);
            if (h == null) return Step.NOTHING;
            if (h.status == TourHold.Status.HELD) {
                if (holdService.releaseHeld(holdId)) return Step.RELEASED;
                h = holds.findById(holdId).orElse(null); // a payment confirmed it in between: it is a paid hold now
                if (h == null) return Step.NOTHING;
            }
            if (h.status != TourHold.Status.CONFIRMED) return Step.NOTHING;
            if (items.countScannedTourVouchersOfHold(holdId) > 0) {
                // scanned on the departure day before the cancel came through: the agency got the money, Waylo decides
                tx.executeWithoutResult(s -> holds.refundFinal(holdId, "SCANNED"));
                log.error("Tour hold {} (order {}) is scanned on a cancelled departure, no automatic refund", holdId, h.orderId);
                return Step.FINAL;
            }
            TourDeparture d = departures.findById(h.departureId).orElseThrow();
            Tour t = tours.findById(h.tourId).orElseThrow();
            orderService.agencyCancelTour(h.orderId, List.of(holdId), t.agencyName + " bu turu iptal etti: " + d.cancelReason);
            if (items.countUnsettledTourItems(holdId) > 0) {
                retryLater(holdId, "item without outcome after the seller cancel");
                return Step.RETRY;
            }
            holdService.release(holdId);
            return Step.REFUNDED;
        } catch (RuntimeException e) {
            if (isFinal(e)) {
                tx.executeWithoutResult(s -> holds.refundFinal(holdId, cut(e.getClass().getSimpleName() + ": " + e.getMessage())));
                log.error("Refund of tour hold {} got a final answer, operations must look at it", holdId, e);
                return Step.FINAL;
            }
            retryLater(holdId, e.getMessage());
            log.warn("Refund of tour hold {} failed, the refund job retries it: {}", holdId, e.getMessage());
            return Step.RETRY;
        }
    }

    private void retryLater(UUID holdId, String why) {
        try {
            tx.executeWithoutResult(s -> holds.refundRetryLater(holdId,
                    Instant.now(clock).plus(CarLicenceRefundService.pause(holds.refundAttempts(holdId)))));
        } catch (RuntimeException e) {
            log.warn("Could not store the retry of tour hold {} ({}): {}", holdId, why, e.getMessage());
        }
    }

    /** Only 409 and 422 (of another service or our own business answers) end the work; the rest is retried. */
    static boolean isFinal(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof SplitException s && (s.getStatus() == 409 || s.getStatus() == 422)) return true;
        }
        return CarLicenceRefundService.isFinal(e);
    }

    private static String cut(String s) {
        return s == null ? null : s.length() > 500 ? s.substring(0, 500) : s;
    }
}
