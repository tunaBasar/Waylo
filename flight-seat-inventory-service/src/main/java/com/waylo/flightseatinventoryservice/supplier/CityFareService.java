package com.waylo.flightseatinventoryservice.supplier;

import com.waylo.flightseatinventoryservice.client.FlightClient;
import com.waylo.flightseatinventoryservice.domain.FlightSeat;
import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.dto.CityConnections;
import com.waylo.flightseatinventoryservice.dto.CityConnections.CityFlight;
import com.waylo.flightseatinventoryservice.dto.FlightSummary;
import com.waylo.flightseatinventoryservice.exception.BadRequestException;
import com.waylo.flightseatinventoryservice.repository.FlightSeatRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

/**
 * TRIP-BUDGET-CONTRACT (D141): the cheapest own flight of every city reached from {@code city}, out on outDate and back on
 * backDate, priced for the party exactly like an offer: seats for adults + children in one cabin, adult fare = the
 * seated-th cheapest free seat, child fare from InternalFlightSupplier (75 %), lap infants free. One flight-service call
 * and one seat query for all flights.
 */
@Service
public class CityFareService {

    /** One leg of a city: party total without the Waylo service fee (package-booking adds it per seated passenger). */
    public record Leg(String flightNumber, String airline, String cabin, String fromCode, String toCode, Instant departureTime,
                      Instant arrivalTime, BigDecimal adultFare, BigDecimal childFare, BigDecimal groupTotal, int available,
                      boolean arrivesLate) { }

    public record CityFares(String city, Leg out, Leg back) { }

    private final FlightClient flightClient;
    private final FlightSeatRepository seats;
    private final InternalFlightSupplier supplier;
    private final Clock clock;

    public CityFareService(FlightClient flightClient, FlightSeatRepository seats, InternalFlightSupplier supplier, Clock clock) {
        this.flightClient = flightClient;
        this.seats = seats;
        this.supplier = supplier;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<CityFares> cheapest(String city, LocalDate outDate, LocalDate backDate, int adults, int children) {
        if (city == null || city.isBlank() || outDate == null || backDate == null || backDate.isBefore(outDate)) {
            throw new BadRequestException("INVALID_SEARCH", "city and outDate <= backDate are required");
        }
        InternalFlightSupplier.requireAdults(adults);
        if (children < 0 || adults + children > InternalFlightSupplier.MAX_ADULTS) {
            throw new BadRequestException("INVALID_SEARCH", "at most " + InternalFlightSupplier.MAX_ADULTS + " seated passengers");
        }
        ApiResponse<CityConnections> r = flightClient.cityConnections(city.trim(), outDate.toString(), backDate.toString());
        CityConnections c = r == null || r.data() == null ? new CityConnections(List.of(), List.of()) : r.data();
        Instant now = clock.instant();
        List<String> numbers = new ArrayList<>();
        c.out().forEach(f -> numbers.add(f.flightNumber()));
        c.back().forEach(f -> numbers.add(f.flightNumber()));
        Map<String, List<FlightSeat>> free = numbers.isEmpty() ? Map.of()
                : seats.findAvailableForFlights(numbers, now).stream().collect(Collectors.groupingBy(FlightSeat::getFlightNumber));
        int seated = adults + children;
        Map<String, Leg> out = new TreeMap<>();
        Map<String, Leg> outLate = new TreeMap<>();
        Map<String, String> names = new TreeMap<>();
        for (CityFlight f : c.out()) {
            Leg leg = price(f, free.getOrDefault(f.flightNumber(), List.of()), seated, adults, children, now, outDate, true);
            if (leg == null) continue;
            String key = fold(f.toCity());
            names.putIfAbsent(key, f.toCity());
            Map<String, Leg> into = leg.arrivesLate() ? outLate : out;
            Leg cur = into.get(key);
            if (cur == null || leg.groupTotal().compareTo(cur.groupTotal()) < 0) into.put(key, leg);
        }
        Map<String, Leg> back = new TreeMap<>();
        for (CityFlight f : c.back()) {
            Leg leg = price(f, free.getOrDefault(f.flightNumber(), List.of()), seated, adults, children, now, backDate, false);
            if (leg == null) continue;
            String key = fold(f.fromCity());
            names.putIfAbsent(key, f.fromCity());
            Leg cur = back.get(key);
            if (cur == null || leg.groupTotal().compareTo(cur.groupTotal()) < 0) back.put(key, leg);
        }
        List<CityFares> result = new ArrayList<>();
        for (Map.Entry<String, String> e : names.entrySet()) {
            Leg o = out.containsKey(e.getKey()) ? out.get(e.getKey()) : outLate.get(e.getKey());
            result.add(new CityFares(e.getValue(), o, back.get(e.getKey())));
        }
        return result;
    }

    /** The cheapest cabin of one flight for the party, or null when not sellable or too few seats. */
    private Leg price(CityFlight f, List<FlightSeat> free, int seated, int adults, int children, Instant now, LocalDate day,
                      boolean outbound) {
        FlightSummary summary = new FlightSummary(f.flightNumber(), f.fromCode(), f.toCode(), f.departureTime(), f.arrivalTime(),
                f.airline(), f.status());
        if (!supplier.sellable(summary, now)) return null;
        Leg best = null;
        for (Map.Entry<String, InternalFlightSupplier.CabinFare> e : InternalFlightSupplier.cabinFares(free, seated).entrySet()) {
            BigDecimal adult = e.getValue().price();
            BigDecimal child = supplier.childFare(adult);
            BigDecimal total = adult.multiply(BigDecimal.valueOf(adults)).add(child.multiply(BigDecimal.valueOf(children)))
                    .setScale(2, java.math.RoundingMode.HALF_UP);
            boolean late = outbound && f.arrivalTime() != null
                    && f.arrivalTime().atZone(ZoneId.of(f.arrivalTimezone())).toLocalDate().isAfter(day);
            Leg leg = new Leg(f.flightNumber(), f.airline(), e.getKey(), f.fromCode(), f.toCode(), f.departureTime(), f.arrivalTime(),
                    adult, child, total, e.getValue().available(), late);
            if (best == null || total.compareTo(best.groupTotal()) < 0) best = leg;
        }
        return best;
    }

    private static String fold(String s) {
        return s == null ? "" : s.trim().toLowerCase(Locale.forLanguageTag("tr"));
    }
}
