package com.waylo.hotelservice.discovery;

import com.waylo.hotelservice.discovery.DiscoveryDtos.Money;
import com.waylo.hotelservice.dto.HotelResponse;
import com.waylo.hotelservice.service.HotelService;
import com.waylo.hotelservice.service.OccupancyRateResolver;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * TRIP-BUDGET-CONTRACT (D141): the cheapest bookable stay per city for exact dates and a party, for the "where can I go"
 * list. Every public hotel is priced from one snapshot (four queries, HotelDiscoveryRepository), each with
 * OneNightPricer.cheapestStay, the rule of an availability offer. One room, like the planner's default.
 */
@Service
public class CityStayService {

    static final int MAX_NIGHTS = 30;
    static final int MAX_DAYS_AHEAD = 330;
    static final int MAX_CITIES = 60;

    /** The cheapest stay of one city: hotel, nights and the total for the whole stay and party. */
    public record CityStay(String city, UUID hotelId, String hotelName, Integer starRating, int nights, Money total) {}

    private final HotelService hotelService;
    private final HotelDiscoveryRepository repository;
    private final OccupancyRateResolver resolver;
    private final Clock clock;

    public CityStayService(HotelService hotelService, HotelDiscoveryRepository repository, OccupancyRateResolver resolver,
                           Clock clock) {
        this.hotelService = hotelService;
        this.repository = repository;
        this.resolver = resolver;
        this.clock = clock;
    }

    public List<CityStay> cheapestStays(LocalDate checkIn, LocalDate checkOut, Integer adultsParam, List<Integer> childrenAges) {
        LocalDate today = LocalDate.now(clock.withZone(HotelDiscoveryService.ZONE));
        if (checkIn == null || checkOut == null || checkIn.isBefore(today) || checkIn.isAfter(today.plusDays(MAX_DAYS_AHEAD))) {
            throw new DiscoveryValidationException("INVALID_DATES", "checkIn must be today up to " + MAX_DAYS_AHEAD + " days ahead");
        }
        long nights = ChronoUnit.DAYS.between(checkIn, checkOut);
        if (nights < 1 || nights > MAX_NIGHTS) {
            throw new DiscoveryValidationException("INVALID_DATES", "a stay has 1 to " + MAX_NIGHTS + " nights");
        }
        int adults = adultsParam == null ? 2 : adultsParam;
        List<Integer> ages = childrenAges == null ? List.of() : childrenAges;
        if (adults < 1 || adults > 10 || ages.size() > 10 || ages.stream().anyMatch(a -> a == null || a < 0 || a > 17)) {
            throw new DiscoveryValidationException("INVALID_GUESTS", "adults 1..10, up to 10 children aged 0..17");
        }
        List<HotelResponse> hotels = hotelService.search(null, null, null);
        Map<UUID, OneNightPricer> pricers = OneNightPricer.perHotel(
                repository.load(hotels.stream().map(HotelResponse::id).toList(), checkIn, checkOut.minusDays(1)),
                resolver, 1, adults, ages.size());
        Map<String, CityStay> best = new LinkedHashMap<>();
        for (HotelResponse h : hotels) {
            OneNightPricer p = pricers.get(h.id());
            if (p == null || h.city() == null || h.city().isBlank()) continue;
            Money total = p.cheapestStay(checkIn, checkOut);
            if (total == null) continue;
            String key = h.city().trim().toLowerCase(java.util.Locale.forLanguageTag("tr"));
            CityStay current = best.get(key);
            if (current == null || total.amount().compareTo(current.total().amount()) < 0) {
                best.put(key, new CityStay(h.city().trim(), h.id(), h.name(), h.starRating(), (int) nights, total));
            }
        }
        List<CityStay> out = new ArrayList<>(best.values());
        out.sort(Comparator.comparing((CityStay c) -> c.total().amount()).thenComparing(CityStay::city));
        return out.size() > MAX_CITIES ? out.subList(0, MAX_CITIES) : out;
    }
}
