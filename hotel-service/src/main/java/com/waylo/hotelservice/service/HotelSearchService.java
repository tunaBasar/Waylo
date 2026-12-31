package com.waylo.hotelservice.service;

import com.waylo.hotelservice.amenity.AmenityMatch;
import com.waylo.hotelservice.dto.AvailableOfferResponse;
import com.waylo.hotelservice.dto.HotelResponse;
import com.waylo.hotelservice.dto.HotelSearchItem;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/** Public catalog search enriched with whole-stay sellability, without changing its response shape. */
@Service
public class HotelSearchService {
    private final HotelService hotels;
    private final AvailabilityService availability;
    private final Clock clock;

    public HotelSearchService(HotelService hotels, AvailabilityService availability, Clock clock) {
        this.hotels = hotels;
        this.availability = availability;
        this.clock = clock;
    }

    /** A sellable hotel with the cheapest offer of the requested stay. */
    public record Hit(HotelResponse hotel, HotelSearchItem.CheapestOffer cheapestOffer) {}

    public List<HotelResponse> search(String city, String country, Integer minStars,
                                      LocalDate checkIn, LocalDate checkOut,
                                      int rooms, int adults, List<Integer> childrenAges) {
        return searchWithOffers(city, country, minStars, checkIn, checkOut, rooms, adults, childrenAges).stream()
                .map(Hit::hotel)
                .toList();
    }

    public List<Hit> searchWithOffers(String city, String country, Integer minStars,
                                      LocalDate checkIn, LocalDate checkOut,
                                      int rooms, int adults, List<Integer> childrenAges) {
        return searchWithOffers(city, country, minStars, checkIn, checkOut, rooms, adults, childrenAges, null);
    }

    /** D123 5.4: with amenities only matching hotels, and with a room level code only offers of matching room types. */
    public List<Hit> searchWithOffers(String city, String country, Integer minStars,
                                      LocalDate checkIn, LocalDate checkOut,
                                      int rooms, int adults, List<Integer> childrenAges, AmenityMatch amenities) {
        // Validate before querying candidates, including when the public catalog is empty.
        if (checkIn == null || checkOut == null) {
            throw new IllegalArgumentException("checkIn and checkOut must both be supplied");
        }
        long nights = ChronoUnit.DAYS.between(checkIn, checkOut);
        if (checkIn.isBefore(LocalDate.now(clock)) || nights < 1 || nights > 30) {
            throw new IllegalArgumentException("Stay must start today or later and last between 1 and 30 nights");
        }
        if (childrenAges != null && childrenAges.stream().anyMatch(java.util.Objects::isNull)) {
            throw new IllegalArgumentException("Children ages must not contain null values");
        }
        List<Integer> ages = childrenAges == null ? List.of() : List.copyOf(childrenAges);
        if (rooms < 1 || rooms > 10 || adults < 1 || adults > 20 || ages.size() > 10
                || adults + ages.size() > 30
                || ages.stream().anyMatch(age -> age < 0 || age > 17)) {
            throw new IllegalArgumentException("Invalid room count, adults or children ages");
        }
        if (rooms > adults) {
            throw new com.waylo.hotelservice.exception.RoomsExceedAdultsException();
        }
        List<Hit> hits = new ArrayList<>();
        List<HotelResponse> candidates = amenities == null ? hotels.search(city, country, minStars)
                : hotels.searchAmong(amenities.hotelIds(), city, country, minStars);
        for (HotelResponse hotel : candidates) {
            List<AvailableOfferResponse> offers = availability
                    .getAvailability(hotel.id(), checkIn, checkOut, rooms, adults, ages).offers();
            if (amenities != null) {
                offers = offers.stream().filter(o -> amenities.allowsRoomType(hotel.id(), o.roomTypeId())).toList();
            }
            if (offers.isEmpty()) {
                continue;
            }
            AvailableOfferResponse cheapest = offers.stream()
                    .min(Comparator.comparing(AvailableOfferResponse::totalAmount, Comparator.nullsLast(Comparator.naturalOrder())))
                    .orElseThrow();
            hits.add(new Hit(hotel, HotelSearchItem.CheapestOffer.of(cheapest)));
        }
        return hits;
    }
}
