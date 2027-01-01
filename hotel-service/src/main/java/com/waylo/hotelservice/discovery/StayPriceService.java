package com.waylo.hotelservice.discovery;

import com.waylo.hotelservice.dto.HotelResponse;
import com.waylo.hotelservice.service.HotelService;
import com.waylo.hotelservice.service.OccupancyRateResolver;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * D130 (01.01.2027): the cheapest total of every public hotel for one stay, party and room count, for crm-service's hotel
 * price alerts. The same snapshot and rule as CityStayService (D141), per hotel instead of per city; crm groups its alerts
 * by stay, so one call answers every alert of that stay.
 */
@Service
public class StayPriceService {

    public record StayPrice(UUID hotelId, String hotelName, String city, BigDecimal total, String currency) {}

    private final HotelService hotelService;
    private final HotelDiscoveryRepository repository;
    private final OccupancyRateResolver resolver;

    public StayPriceService(HotelService hotelService, HotelDiscoveryRepository repository, OccupancyRateResolver resolver) {
        this.hotelService = hotelService;
        this.repository = repository;
        this.resolver = resolver;
    }

    public List<StayPrice> prices(LocalDate checkIn, LocalDate checkOut, int adults, int rooms, List<Integer> childrenAges) {
        long nights = checkIn == null || checkOut == null ? 0 : ChronoUnit.DAYS.between(checkIn, checkOut);
        if (nights < 1 || nights > CityStayService.MAX_NIGHTS) {
            throw new DiscoveryValidationException("INVALID_DATES", "a stay has 1 to " + CityStayService.MAX_NIGHTS + " nights");
        }
        List<Integer> ages = childrenAges == null ? List.of() : childrenAges;
        if (adults < 1 || adults > 10 || rooms < 1 || rooms > 10 || ages.size() > 10) {
            throw new DiscoveryValidationException("INVALID_GUESTS", "adults 1..10, rooms 1..10, up to 10 children");
        }
        List<HotelResponse> hotels = hotelService.search(null, null, null);
        Map<UUID, OneNightPricer> pricers = OneNightPricer.perHotel(
                repository.load(hotels.stream().map(HotelResponse::id).toList(), checkIn, checkOut.minusDays(1)),
                resolver, rooms, adults, ages.size());
        List<StayPrice> out = new ArrayList<>();
        for (HotelResponse h : hotels) {
            OneNightPricer p = pricers.get(h.id());
            if (p == null) continue;
            DiscoveryDtos.Money total = p.cheapestStay(checkIn, checkOut);
            if (total != null) out.add(new StayPrice(h.id(), h.name(), h.city(), total.amount(), total.currency()));
        }
        return out;
    }
}
