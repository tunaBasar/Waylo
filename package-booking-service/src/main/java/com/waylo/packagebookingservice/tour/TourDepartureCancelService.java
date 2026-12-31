package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.service.OrderService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 8.4: the agency cancels a departure (also when the minimum is not reached). The departure is
 * marked CANCELLED first in its own transaction, so no new place can be taken; then every unpaid hold gives its places
 * back and every paid hold is refunded in full through the seller cancellation path of the orders
 * ({@link OrderService#agencyCancelTour}, the same path as a bus trip cancelled by its company). A failed refund is
 * logged and counted; calling cancel again retries it (every step is idempotent).
 */
@Service
public class TourDepartureCancelService {

    public record Result(TourDtos.Departure departure, int refundedHolds, int releasedHolds, int failedHolds) { }

    private static final Logger log = LoggerFactory.getLogger(TourDepartureCancelService.class);

    private final TourService tourService;
    private final TourDepartureRepository departures;
    private final TourHoldRepository holds;
    private final TourHoldService holdService;
    private final OrderService orderService;
    private final TransactionTemplate tx;
    private final Clock clock;

    public TourDepartureCancelService(TourService tourService, TourDepartureRepository departures, TourHoldRepository holds,
                                      TourHoldService holdService, OrderService orderService,
                                      PlatformTransactionManager txManager, Clock clock) {
        this.tourService = tourService;
        this.departures = departures;
        this.holds = holds;
        this.holdService = holdService;
        this.orderService = orderService;
        this.tx = new TransactionTemplate(txManager);
        this.clock = clock;
    }

    public Result cancel(UUID userId, UUID orgId, UUID tourId, UUID departureId, String reason) {
        tourService.requireTourManage(userId, orgId);
        String r = reason == null ? "" : reason.trim();
        if (r.length() < 5 || r.length() > 500) throw TourException.invalid("reason", "Reason must be 5 to 500 characters");
        Tour tour = tx.execute(s -> {
            Tour t = tourService.ownedBy(orgId, tourId);
            TourDeparture d = tourService.departureOf(tourId, departureId);
            if (!TourService.startOf(d).isAfter(Instant.now(clock)) && d.state != TourDeparture.State.CANCELLED) {
                throw TourException.state("A departure that has started cannot be cancelled");
            }
            if (d.state != TourDeparture.State.CANCELLED) {
                d.state = TourDeparture.State.CANCELLED;
                d.cancelReason = r;
                d.cancelledAt = Instant.now(clock);
                d.updatedAt = d.cancelledAt;
                departures.save(d);
            }
            return t;
        });
        String message = tour.agencyName + " bu turu iptal etti: " + r;
        int refunded = 0;
        int released = 0;
        int failed = 0;
        List<TourHold> open = holds.findByDepartureIdAndStatusIn(departureId, List.of(TourHold.Status.HELD, TourHold.Status.CONFIRMED));
        for (TourHold h : open) {
            try {
                if (h.status == TourHold.Status.CONFIRMED) {
                    orderService.agencyCancelTour(h.orderId, List.of(h.id), message);
                    holdService.release(h.id);
                    refunded++;
                } else if (holdService.release(h.id)) {
                    released++;
                }
            } catch (RuntimeException e) {
                failed++;
                log.error("Refund of tour hold {} (order {}) after the departure {} was cancelled failed, cancel again to retry",
                        h.id, h.orderId, departureId, e);
            }
        }
        TourDeparture after = departures.findById(departureId).orElseThrow();
        return new Result(TourService.departure(after, (int) holds.soldPlaces(departureId)), refunded, released, failed);
    }
}
