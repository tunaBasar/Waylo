package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.CarRentalPickupClient;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.repository.CarReturnItemRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.UUID;

/**
 * s2-3 (01.01.2027, #ef3c41d0): the QR scan stores the pickup in car-rental-service first and then in the order; a restart,
 * a timeout or a lost answer between the two leaves the car on the road while the order says "not picked up". Every hour
 * this job asks car-rental-service about car items of the last and next 30 days (a car can leave before its booked time) the order has not seen picked
 * up, and repairs the order side through the same idempotent path as the return record
 * ({@link RentalReturnReleaseService#adoptPickup}, then {@link RentalReturnReleaseService#recordReturn} when the car is
 * back). Running it twice changes nothing. Each repair is one log line for operations ("CAR-RECONCILE").
 */
@Service
public class CarHandoverReconcileService {

    private static final Logger log = LoggerFactory.getLogger(CarHandoverReconcileService.class);
    static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");

    private final CarReturnItemRepository items;
    private final CarRentalPickupClient cars;
    private final RentalReturnReleaseService releases;
    private final Clock clock;

    public CarHandoverReconcileService(CarReturnItemRepository items, CarRentalPickupClient cars,
                                       RentalReturnReleaseService releases, Clock businessClock) {
        this.items = items;
        this.cars = cars;
        this.releases = releases;
        this.clock = businessClock;
    }

    @Scheduled(fixedDelayString = "${waylo.car.handover-reconcile-interval-ms:3600000}", initialDelay = 120000)
    public void scheduled() { run(); }

    /** Returns how many items were repaired. car-rental-service down: the run stops and the next one tries again. */
    public int run() {
        LocalDateTime now = LocalDateTime.ofInstant(clock.instant(), ISTANBUL);
        int repaired = 0;
        for (OrderItem i : items.findNotPickedUpBetween(now.minusDays(30), now.plusDays(30))) {
            UUID rental = i.getFulfillmentRef();
            CarRentalPickupClient.RentalStateDto s;
            try {
                var env = cars.state(rental);
                s = env == null ? null : env.data();
            } catch (RuntimeException e) {
                log.warn("CAR-RECONCILE car-rental-service not reachable, next run tries again: {}", e.getMessage());
                break;
            }
            if (s == null || s.pickedUpAt() == null) continue;
            if (!releases.adoptPickup(i.getId(), s.pickedUpAt())) continue;
            repaired++;
            log.error("CAR-RECONCILE order item {} (order {}, rental {}) was handed over at {} in car-rental-service but not in "
                    + "the order; order repaired{}", i.getId(), i.getOrderId(), rental, s.pickedUpAt(),
                    s.returnedAt() == null ? "" : ", return recorded, money released by the return rule");
            if (s.returnedAt() != null) {
                for (UUID due : releases.recordReturn(rental, s.pickedUpAt())) releases.releaseQuietly(due);
            }
        }
        return repaired;
    }
}
