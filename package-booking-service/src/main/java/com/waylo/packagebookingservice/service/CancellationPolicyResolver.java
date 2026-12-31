package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.ZoneId;

/**
 * Chooses the policy snapshot written on a new order item. Hotel: the rate plan policy from the hold. Car, bus, flight:
 * platform configuration (waylo.cancellation.{car,bus,flight}.*); unconfigured means FREE_CANCELLATION. No numbers are
 * invented here, see CANCELLATION-CONTRACT.md.
 */
@Component
public class CancellationPolicyResolver {

    static final ZoneId ZONE = ZoneId.of("Europe/Istanbul");

    private final String[] policy = new String[3];
    private final Integer[] hours = new Integer[3];

    public CancellationPolicyResolver(
            @Value("${waylo.cancellation.car.policy:}") String carPolicy,
            @Value("${waylo.cancellation.car.free-hours-before:}") String carHours,
            @Value("${waylo.cancellation.bus.policy:}") String busPolicy,
            @Value("${waylo.cancellation.bus.free-hours-before:}") String busHours,
            @Value("${waylo.cancellation.flight.policy:}") String flightPolicy,
            @Value("${waylo.cancellation.flight.free-hours-before:}") String flightHours) {
        set(0, carPolicy, carHours);
        set(1, busPolicy, busHours);
        set(2, flightPolicy, flightHours);
    }

    private void set(int i, String p, String h) {
        String pol = p == null || p.isBlank() ? "FREE_CANCELLATION" : p.trim();
        if (!pol.equals("FREE_CANCELLATION") && !pol.equals("NON_REFUNDABLE") && !pol.equals("FREE_UNTIL")) {
            throw new IllegalStateException("Invalid cancellation policy '" + pol + "'");
        }
        Integer hrs = h == null || h.isBlank() ? null : Integer.valueOf(h.trim());
        if (pol.equals("FREE_UNTIL") && (hrs == null || hrs < 0)) {
            throw new IllegalStateException("FREE_UNTIL needs a non-negative free-hours-before");
        }
        policy[i] = pol;
        hours[i] = pol.equals("FREE_UNTIL") ? hrs : null;
    }

    /**
     * DECISIONS-3112 8.2 and Paket Tur Sözleşmeleri Yönetmeliği m.16 ("en az otuz gün önce", calendar days): free until
     * the END of the Istanbul day that lies N days (1..30) before the departure date, then no refund. Hours before the
     * departure time = (N - 1) * 24 + its hour (minutes dropped, in the customer's favour). Call after setPickupAt. A
     * missing or out of range N counts as 30, so a tour is never sold with less than the law.
     */
    public void applyTour(OrderItem item, Integer freeDaysBefore) {
        item.setCancellationPolicy("FREE_UNTIL");
        item.setCancelFreeHoursBefore(tourFreeHours(freeDaysBefore, item.getPickupAt()));
    }

    static int tourFreeHours(Integer freeDaysBefore, java.time.LocalDateTime departure) {
        int days = freeDaysBefore == null || freeDaysBefore < 1 || freeDaysBefore > 30 ? 30 : freeDaysBefore;
        return (days - 1) * 24 + (departure == null ? 0 : departure.getHour());
    }

    /** Hotel: rate plan policy from the hold. A missing value (older hotel-service) falls back to FREE_CANCELLATION. */
    public void applyHotel(OrderItem item, String holdPolicy, Integer freeDaysBefore) {
        if ("NON_REFUNDABLE".equals(holdPolicy)) {
            item.setCancellationPolicy("NON_REFUNDABLE");
            item.setCancelFreeHoursBefore(null);
        } else if (freeDaysBefore != null && freeDaysBefore >= 0) {
            // N days before check-in 00:00 Europe/Istanbul (see CANCELLATION-CONTRACT.md, decision 2)
            item.setCancellationPolicy("FREE_UNTIL");
            item.setCancelFreeHoursBefore(freeDaysBefore * 24);
        } else {
            item.setCancellationPolicy("FREE_CANCELLATION");
            item.setCancelFreeHoursBefore(null);
        }
    }

    public void applyConfigured(OrderItem item) {
        int i = switch (item.getVertical()) {
            case CAR -> 0;
            case BUS -> 1; // no TOUR case: a tour carries its own terms (applyTour)
            case FLIGHT -> 2;
            default -> -1;
        };
        if (i < 0) return;
        item.setCancellationPolicy(policy[i]);
        item.setCancelFreeHoursBefore(hours[i]);
    }

    /** Effective platform configuration of one vertical (CAR, BUS, FLIGHT) for the public policy read. Null for others. */
    public Integer[] effective(OrderItemVertical v) {
        int i = switch (v) {
            case CAR -> 0;
            case BUS -> 1; // no TOUR case: a tour carries its own terms (applyTour)
            case FLIGHT -> 2;
            default -> -1;
        };
        return i < 0 ? null : new Integer[]{i};
    }

    public String policyOf(OrderItemVertical v) {
        Integer[] i = effective(v);
        return i == null ? null : policy[i[0]];
    }

    public Integer freeHoursOf(OrderItemVertical v) {
        Integer[] i = effective(v);
        return i == null ? null : hours[i[0]];
    }

    /** Start of the service, the reference point of FREE_UNTIL. Null when unknown. */
    public static Instant serviceStart(OrderItem item) {
        if (item.getVertical() == OrderItemVertical.HOTEL && item.getCheckIn() != null) {
            return item.getCheckIn().atStartOfDay(ZONE).toInstant();
        }
        if (item.getVertical() == OrderItemVertical.FLIGHT) return item.getDepartureAt();
        if (item.getPickupAt() != null) return item.getPickupAt().atZone(ZONE).toInstant();
        return null;
    }
}
