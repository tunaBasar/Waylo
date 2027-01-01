package com.waylo.crmservice.service;

import com.waylo.crmservice.client.BusFareClient;
import com.waylo.crmservice.client.HotelStayPriceClient;
import com.waylo.crmservice.client.FlightFareClient;
import com.waylo.crmservice.domain.PriceAlert;
import feign.FeignException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;

/**
 * The current lowest per-passenger price of an alert's route and date, the same number the result pages show
 * (flight / bus fare calendar with days=1).
 */
@Component
public class FareLookup {

    private static final Logger log = LoggerFactory.getLogger(FareLookup.class);

    public enum Kind { OK, CLIENT_ERROR, UNAVAILABLE }

    /** OK: minPrice / currency are null when nothing is on sale. CLIENT_ERROR: 4xx. UNAVAILABLE: 5xx, timeout, I/O. */
    public record Quote(Kind kind, BigDecimal minPrice, String currency) {
        public static Quote ok(BigDecimal minPrice, String currency) {
            return new Quote(Kind.OK, minPrice == null ? null : minPrice.setScale(2, RoundingMode.HALF_UP),
                    minPrice == null ? null : currency);
        }
    }

    private final FlightFareClient flights;
    private final BusFareClient buses;
    private final HotelStayPriceClient hotels;

    public FareLookup(FlightFareClient flights, BusFareClient buses, HotelStayPriceClient hotels) {
        this.flights = flights;
        this.buses = buses;
        this.hotels = hotels;
    }

    /** D130: the stay of a hotel alert, the key the job groups alerts by (one hotel-service call per key). */
    public record Stay(LocalDate checkIn, LocalDate checkOut, int adults, int rooms, List<Integer> childrenAges) {
        public static Stay of(PriceAlert a) {
            String ages = a.getChildrenAges();
            List<Integer> list = ages == null || ages.isBlank() ? List.of()
                    : java.util.Arrays.stream(ages.split(",")).map(String::trim).map(Integer::valueOf).toList();
            return new Stay(a.getTravelDate(), a.getCheckOut(), a.getAdults(), a.getRooms() == null ? 1 : a.getRooms(), list);
        }
    }

    /** All hotel totals of one stay, or null when hotel-service did not answer (5xx, timeout); empty on a 4xx. */
    public List<HotelStayPriceClient.StayPrice> hotelPrices(Stay s) {
        try {
            HotelStayPriceClient.Envelope<List<HotelStayPriceClient.StayPrice>> r =
                    hotels.stayPrices(s.checkIn(), s.checkOut(), s.adults(), s.rooms(), s.childrenAges().isEmpty() ? null : s.childrenAges());
            return r == null || r.data() == null ? List.of() : r.data();
        } catch (FeignException e) {
            if (e.status() >= 400 && e.status() < 500) {
                log.info("Hotel stay prices {} rejected: HTTP {}", s, e.status());
                return List.of();
            }
            log.warn("Hotel stay prices {} unavailable: {}", s, e.getMessage());
            return null;
        } catch (RuntimeException e) {
            log.warn("Hotel stay prices {} failed: {}", s, e.getMessage());
            return null;
        }
    }

    /** The cheapest total of a hotel alert in a price list: its hotel, else the cheapest hotel of its city. */
    public static Quote pick(PriceAlert a, List<HotelStayPriceClient.StayPrice> prices) {
        if (prices == null) return new Quote(Kind.UNAVAILABLE, null, null);
        String city = PlaceKeys.fold(a.getOrigin());
        return prices.stream()
                .filter(p -> p.total() != null && (a.getHotelId() != null ? a.getHotelId().equals(p.hotelId()) : city.equals(PlaceKeys.fold(p.city()))))
                .min(java.util.Comparator.comparing(HotelStayPriceClient.StayPrice::total))
                .map(p -> Quote.ok(p.total(), p.currency())).orElse(Quote.ok(null, null));
    }

    /** One hotel alert on its own (at creation). */
    public Quote hotel(PriceAlert a) {
        return pick(a, hotelPrices(Stay.of(a)));
    }

    public Quote current(PriceAlert.Vertical vertical, String origin, String destination, LocalDate date, int adults) {
        try {
            if (vertical == PriceAlert.Vertical.FLIGHT) {
                FlightFareClient.Envelope<List<FlightFareClient.FareDay>> r = flights.calendar(origin, destination, date, 1, adults);
                FlightFareClient.FareDay d = r == null || r.data() == null ? null : r.data().stream()
                        .filter(x -> Objects.equals(date, x.date())).findFirst().orElse(null);
                return d == null ? Quote.ok(null, null) : Quote.ok(d.minPrice(), d.currency());
            }
            BusFareClient.Envelope<List<BusFareClient.FareDay>> r = buses.calendar(origin, destination, date, 1);
            BusFareClient.FareDay d = r == null || r.data() == null ? null : r.data().stream()
                    .filter(x -> Objects.equals(date, x.date())).findFirst().orElse(null);
            return d == null ? Quote.ok(null, null) : Quote.ok(d.minPrice(), d.currency());
        } catch (FeignException e) {
            if (e.status() >= 400 && e.status() < 500) {
                log.info("Fare lookup {} {}->{} {} rejected: HTTP {}", vertical, origin, destination, date, e.status());
                return new Quote(Kind.CLIENT_ERROR, null, null);
            }
            log.warn("Fare lookup {} {}->{} {} unavailable: {}", vertical, origin, destination, date, e.getMessage());
            return new Quote(Kind.UNAVAILABLE, null, null);
        } catch (RuntimeException e) {
            log.warn("Fare lookup {} {}->{} {} failed: {}", vertical, origin, destination, date, e.getMessage());
            return new Quote(Kind.UNAVAILABLE, null, null);
        }
    }
}
