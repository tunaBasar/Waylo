package com.waylo.hotelservice.discovery;

import com.waylo.hotelservice.discovery.DiscoveryDtos.Money;
import com.waylo.hotelservice.domain.DailyInventory;
import com.waylo.hotelservice.domain.DailyRate;
import com.waylo.hotelservice.domain.HotelRoomType;
import com.waylo.hotelservice.domain.RatePlan;
import com.waylo.hotelservice.dto.RoomGuestsResponse;
import com.waylo.hotelservice.service.OccupancyRateResolver;
import com.waylo.hotelservice.service.RoomGroupSplit;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Prices 1-night stays of ONE hotel from preloaded rows, with the exact rules
 * AvailabilityServiceImpl.buildOffers applies to a 1-night stay: room type fits the group
 * (maxAdults, maxOccupancy, maxChildren), an inventory row exists, is not stop-sell and has
 * available >= rooms, OccupancyRateResolver finds a rate row for that (room type, active rate plan),
 * total = sum over the rooms of the rate for the people in each room (RoomGroupSplit, PERSONA-FIXES 13). The cheapest such offer is returned.
 */
final class OneNightPricer {

    private static final Comparator<Money> CHEAPEST =
            Comparator.comparing(Money::amount).thenComparing(Money::currency);

    private final List<HotelRoomType> fitting = new ArrayList<>();
    private final Map<UUID, List<RoomGuestsResponse>> splits = new HashMap<>();
    private final List<RatePlan> ratePlans;
    private final Map<String, DailyInventory> inventory = new HashMap<>();
    private final Map<String, List<DailyRate>> rates = new HashMap<>();
    private final OccupancyRateResolver resolver;
    private final int rooms;

    OneNightPricer(List<HotelRoomType> roomTypes, List<RatePlan> ratePlans, List<DailyInventory> inv,
                   List<DailyRate> rateRows, OccupancyRateResolver resolver, int rooms, int adults, int children) {
        this.ratePlans = ratePlans;
        this.resolver = resolver;
        this.rooms = rooms;
        for (HotelRoomType rt : roomTypes) {
            List<RoomGuestsResponse> split = RoomGroupSplit.split(rooms, adults, children,
                    rt.getMaxAdults(), rt.getMaxChildren(), rt.getMaxOccupancy());
            if (split != null) {
                fitting.add(rt);
                splits.put(rt.getId(), split);
            }
        }
        for (DailyInventory di : inv) {
            inventory.put(di.getRoomTypeId() + "|" + di.getStayDate(), di);
        }
        for (DailyRate dr : rateRows) {
            rates.computeIfAbsent(dr.getRoomTypeId() + "|" + dr.getRatePlanId() + "|" + dr.getStayDate(),
                    k -> new ArrayList<>()).add(dr);
        }
    }

    /** Cheapest total of a 1-night stay starting {@code night}, or null when nothing is bookable. */
    Money cheapest(LocalDate night) {
        Money best = null;
        for (HotelRoomType rt : fitting) {
            DailyInventory di = inventory.get(rt.getId() + "|" + night);
            if (di == null || di.isStopSell() || di.getAvailable() < rooms) {
                continue;
            }
            for (RatePlan rp : ratePlans) {
                RoomGroupSplit.NightPrice price = RoomGroupSplit.priceNight(splits.get(rt.getId()),
                        rt.getMaxOccupancy(), rates.get(rt.getId() + "|" + rp.getId() + "|" + night), resolver);
                if (price == null || price.mixedCurrency()) {
                    continue;
                }
                Money total = new Money(price.amount(), price.currency());
                if (best == null || CHEAPEST.compare(total, best) < 0) {
                    best = total;
                }
            }
        }
        return best;
    }

    /**
     * D141: cheapest total of the whole stay [checkIn, checkOut) with ONE room type and ONE rate plan for every night, the
     * rule of AvailabilityServiceImpl.buildOffers (stock for every night, one currency), or null when none is bookable.
     */
    Money cheapestStay(LocalDate checkIn, LocalDate checkOut) {
        Money best = null;
        for (HotelRoomType rt : fitting) {
            for (RatePlan rp : ratePlans) {
                java.math.BigDecimal total = java.math.BigDecimal.ZERO;
                String currency = null;
                boolean ok = true;
                for (LocalDate night = checkIn; night.isBefore(checkOut); night = night.plusDays(1)) {
                    DailyInventory di = inventory.get(rt.getId() + "|" + night);
                    if (di == null || di.isStopSell() || di.getAvailable() < rooms) { ok = false; break; }
                    RoomGroupSplit.NightPrice price = RoomGroupSplit.priceNight(splits.get(rt.getId()),
                            rt.getMaxOccupancy(), rates.get(rt.getId() + "|" + rp.getId() + "|" + night), resolver);
                    if (price == null || price.mixedCurrency() || (currency != null && !currency.equals(price.currency()))) {
                        ok = false;
                        break;
                    }
                    currency = price.currency();
                    total = total.add(price.amount());
                }
                if (!ok || currency == null) continue;
                Money m = new Money(total, currency);
                if (best == null || CHEAPEST.compare(m, best) < 0) best = m;
            }
        }
        return best;
    }

    /** Groups a multi-hotel snapshot into one pricer per hotel id. */
    static Map<UUID, OneNightPricer> perHotel(HotelDiscoveryRepository.Snapshot s, OccupancyRateResolver resolver,
                                              int rooms, int adults, int children) {
        Map<UUID, List<HotelRoomType>> rt = new HashMap<>();
        Map<UUID, List<RatePlan>> rp = new HashMap<>();
        Map<UUID, List<DailyInventory>> inv = new HashMap<>();
        Map<UUID, List<DailyRate>> dr = new HashMap<>();
        s.roomTypes().forEach(x -> rt.computeIfAbsent(x.getHotelId(), k -> new ArrayList<>()).add(x));
        s.ratePlans().forEach(x -> rp.computeIfAbsent(x.getHotelId(), k -> new ArrayList<>()).add(x));
        s.inventory().forEach(x -> inv.computeIfAbsent(x.getHotelId(), k -> new ArrayList<>()).add(x));
        s.rates().forEach(x -> dr.computeIfAbsent(x.getHotelId(), k -> new ArrayList<>()).add(x));
        Map<UUID, OneNightPricer> out = new HashMap<>();
        for (UUID hotelId : rt.keySet()) {
            out.put(hotelId, new OneNightPricer(rt.get(hotelId), rp.getOrDefault(hotelId, List.of()),
                    inv.getOrDefault(hotelId, List.of()), dr.getOrDefault(hotelId, List.of()),
                    resolver, rooms, adults, children));
        }
        return out;
    }
}
