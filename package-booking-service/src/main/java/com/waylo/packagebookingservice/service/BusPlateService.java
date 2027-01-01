package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.BusBoardingClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * y10-3 (01.01.2027): the plate of the bus of a confirmed bus item, for its customer. Read from bus-service when the
 * order is shown (the company may change the bus), cached one minute per booking, and only from 24 hours before the
 * departure until a day after it (before that it may still change). An unknown plate or bus-service not answering: no line.
 */
@Service
public class BusPlateService {

    private static final Logger log = LoggerFactory.getLogger(BusPlateService.class);
    static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");
    static final Duration SHOW_BEFORE = Duration.ofHours(24);
    static final Duration CACHE = Duration.ofMinutes(1);

    public record BusPlate(UUID orderItemId, String plate, Instant readAt) { }

    private record Cached(String plate, Instant readAt) { }

    private final OrderRepository orders;
    private final OrderItemRepository items;
    private final BusBoardingClient bus;
    private final Clock clock;
    private final Map<UUID, Cached> cache = new ConcurrentHashMap<>();

    public BusPlateService(OrderRepository orders, OrderItemRepository items, BusBoardingClient bus, Clock businessClock) {
        this.orders = orders;
        this.items = items;
        this.bus = bus;
        this.clock = businessClock;
    }

    /** True from 24 hours before the departure (wall clock of Istanbul) until one day after it. */
    static boolean shown(LocalDateTime departure, Instant now) {
        if (departure == null) return false;
        Instant dep = departure.atZone(ISTANBUL).toInstant();
        return !now.isBefore(dep.minus(SHOW_BEFORE)) && !now.isAfter(dep.plus(Duration.ofDays(1)));
    }

    public List<BusPlate> forCustomer(UUID userId, UUID orderId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        Order order = orders.findById(orderId).orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
        if (!userId.equals(order.getCustomerId())) throw new ResourceNotFoundException("Order", "id", orderId);
        Instant now = clock.instant();
        List<BusPlate> out = new ArrayList<>();
        for (OrderItem i : items.findByOrderId(orderId)) {
            if (i.getVertical() != OrderItemVertical.BUS || i.getFulfillmentRef() == null || i.getCancelOutcome() != null) continue;
            if (!shown(i.getPickupAt(), now)) continue;
            Cached c = read(i.getFulfillmentRef(), now);
            if (c != null && c.plate() != null && !c.plate().isBlank()) out.add(new BusPlate(i.getId(), c.plate().trim(), c.readAt()));
        }
        return out;
    }

    private Cached read(UUID bookingId, Instant now) {
        Cached c = cache.get(bookingId);
        if (c != null && c.readAt().plus(CACHE).isAfter(now)) return c;
        try {
            var env = bus.plate(bookingId);
            Cached fresh = new Cached(env == null || env.data() == null ? null : env.data().plate(), now);
            cache.put(bookingId, fresh);
            return fresh;
        } catch (RuntimeException e) {
            log.warn("Plate of bus booking {} not read: {}", bookingId, e.getMessage());
            return c; // the last one read, if any
        }
    }
}
