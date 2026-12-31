package com.waylo.hotelservice.service;

import com.waylo.hotelservice.domain.DailyRate;
import com.waylo.hotelservice.dto.RoomGuestsResponse;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * PERSONA-FIXES 13.1/13.2: the ONE place that spreads a group over several rooms of one room type and prices a
 * night for all of them. Availability, dated search, calendar, discover and quote all call this class.
 *
 * <p>Split: adults as evenly as possible (the first rooms take one more), then every child goes to the room with the
 * fewest people that may still take a child (the first one on a tie). A room type fits when every room keeps its
 * maxAdults, maxChildren and maxOccupancy. With one room the result is exactly the old single-room check.
 * Price of a night = sum over the rooms of the rate for the people in that room.
 */
public final class RoomGroupSplit {

    public static final int MAX_ROOMS = 10;
    public static final String ROOMS_EXCEED_ADULTS = "ROOMS_EXCEED_ADULTS";
    public static final String ROOMS_EXCEED_ADULTS_MESSAGE = "Her odada en az bir yetişkin olmalı.";

    private RoomGroupSplit() {
    }

    /** Result of pricing one night for the whole group. {@code mixedCurrency} true means no single currency. */
    public record NightPrice(BigDecimal amount, String currency, boolean mixedCurrency) {
    }

    /**
     * Spreads the group. Returns the guests of every room in room order, or null when the room type cannot take the
     * group in {@code rooms} rooms. Requires 1 <= rooms <= adults (callers refuse more rooms than adults first).
     */
    public static List<RoomGuestsResponse> split(int rooms, int adults, int children,
                                                 int maxAdults, int maxChildren, int maxOccupancy) {
        if (rooms < 1 || adults < rooms || children < 0) {
            return null;
        }
        int[] a = new int[rooms];
        int[] c = new int[rooms];
        int base = adults / rooms;
        int extra = adults % rooms;
        for (int i = 0; i < rooms; i++) {
            a[i] = base + (i < extra ? 1 : 0);
            if (a[i] > maxAdults || a[i] > maxOccupancy) {
                return null;
            }
        }
        for (int child = 0; child < children; child++) {
            int pick = -1;
            int pickPeople = Integer.MAX_VALUE;
            for (int i = 0; i < rooms; i++) {
                int people = a[i] + c[i];
                if (c[i] < maxChildren && people < maxOccupancy && people < pickPeople) {
                    pick = i;
                    pickPeople = people;
                }
            }
            if (pick < 0) {
                return null;
            }
            c[pick]++;
        }
        List<RoomGuestsResponse> out = new ArrayList<>(rooms);
        for (int i = 0; i < rooms; i++) {
            out.add(new RoomGuestsResponse(a[i], c[i]));
        }
        return out;
    }

    /**
     * Adds the ages to a split: the rooms take the children's ages in the given order, room by room, as many as the
     * split put into each room. Null when the counts do not match the ages (nothing is guessed then).
     */
    public static List<com.waylo.hotelservice.dto.RoomGuestAgesResponse> withAges(List<RoomGuestsResponse> split, List<Integer> ages) {
        if (split == null || ages == null) return null;
        int total = split.stream().mapToInt(RoomGuestsResponse::children).sum();
        if (total != ages.size()) return null;
        List<com.waylo.hotelservice.dto.RoomGuestAgesResponse> out = new ArrayList<>(split.size());
        int next = 0;
        for (RoomGuestsResponse r : split) {
            out.add(new com.waylo.hotelservice.dto.RoomGuestAgesResponse(r.adults(), List.copyOf(ages.subList(next, next + r.children()))));
            next += r.children();
        }
        return out;
    }

    /**
     * Same spread without capacity limits: used only to describe an already stored quote whose room type can no
     * longer be loaded. Children go to the emptiest room, first on a tie.
     */
    public static List<RoomGuestsResponse> splitUnbounded(int rooms, int adults, int children) {
        return split(rooms, Math.max(adults, rooms), children, Integer.MAX_VALUE, Integer.MAX_VALUE, Integer.MAX_VALUE);
    }

    /**
     * Smallest number of rooms (at most 10 and at most the adults) with which one of the given room types
     * fits the group, or null when no number helps. Each element is {maxAdults, maxChildren, maxOccupancy}.
     */
    public static Integer roomsNeeded(Collection<int[]> roomTypeLimits, int adults, int children) {
        int limit = Math.min(MAX_ROOMS, adults);
        for (int rooms = 1; rooms <= limit; rooms++) {
            for (int[] t : roomTypeLimits) {
                if (split(rooms, adults, children, t[0], t[1], t[2]) != null) {
                    return rooms;
                }
            }
        }
        return null;
    }

    /**
     * Price of one night for all rooms: the sum of the resolved rate of every room. Null when any room cannot be
     * priced. Rooms with the same people share one rate row, rooms with different currencies mark the night mixed.
     */
    public static NightPrice priceNight(List<RoomGuestsResponse> split, int maxOccupancy,
                                        Collection<DailyRate> nightRows, OccupancyRateResolver resolver) {
        Map<Integer, Integer> countByOccupancy = new HashMap<>();
        for (RoomGuestsResponse room : split) {
            countByOccupancy.merge(room.adults() + room.children(), 1, Integer::sum);
        }
        BigDecimal total = BigDecimal.ZERO;
        String currency = null;
        boolean mixed = false;
        for (Map.Entry<Integer, Integer> e : countByOccupancy.entrySet()) {
            DailyRate rate = resolver.resolve(nightRows, e.getKey(), maxOccupancy);
            if (rate == null) {
                return null;
            }
            if (currency == null) {
                currency = rate.getCurrency();
            } else if (!currency.equals(rate.getCurrency())) {
                mixed = true;
            }
            total = total.add(rate.getAmount().multiply(BigDecimal.valueOf(e.getValue())));
        }
        return mixed ? new NightPrice(null, null, true) : new NightPrice(total, currency, false);
    }
}
