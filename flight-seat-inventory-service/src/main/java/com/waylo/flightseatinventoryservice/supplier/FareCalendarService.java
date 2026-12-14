package com.waylo.flightseatinventoryservice.supplier;

import com.waylo.flightseatinventoryservice.client.AirportClient;
import com.waylo.flightseatinventoryservice.client.FlightClient;
import com.waylo.flightseatinventoryservice.domain.FlightSeat;
import com.waylo.flightseatinventoryservice.dto.AirportSummary;
import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.dto.FlightSummary;
import com.waylo.flightseatinventoryservice.exception.BadRequestException;
import com.waylo.flightseatinventoryservice.exception.ServiceUnavailableException;
import com.waylo.flightseatinventoryservice.repository.FlightSeatRepository;
import com.waylo.flightseatinventoryservice.supplier.InternalFlightSupplier.CabinFare;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FareDay;
import feign.FeignException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Low-fare date strip (SEARCH-DISCOVERY-CONTRACT.md section 10): per day the cheapest per-passenger price that
 * {@link InternalFlightSupplier#searchOffers} returns for that date. One flight-service window search and one seat query.
 */
@Service
public class FareCalendarService {

    static final ZoneId BUSINESS_ZONE = ZoneId.of("Europe/Istanbul");
    static final int MAX_DAYS = 31;

    private final InternalFlightSupplier supplier;
    private final FlightClient flightClient;
    private final AirportClient airportClient;
    private final FlightSeatRepository seats;
    private final Clock clock;

    public FareCalendarService(InternalFlightSupplier supplier, FlightClient flightClient, AirportClient airportClient,
                               FlightSeatRepository seats, Clock clock) {
        this.supplier = supplier;
        this.flightClient = flightClient;
        this.airportClient = airportClient;
        this.seats = seats;
        this.clock = clock;
    }

    /** {@code from}/{@code to} are expected trimmed and upper-cased by the caller (same as the offer search). */
    @Transactional(readOnly = true)
    public List<FareDay> calendar(String from, String to, LocalDate start, int days, int adults) {
        return calendar(from, to, start, days, adults, null);
    }

    /** cabin null: every cabin; else only that cabin's fares (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 1). */
    @Transactional(readOnly = true)
    public List<FareDay> calendar(String from, String to, LocalDate start, int days, int adults, String cabin) {
        return calendar(from, to, start, days, adults, cabin, 0);
    }

    /**
     * children (FLIGHT-CHILDREN-CONTRACT.md 1): a child takes a seat at the adult fare, so a day needs adults + children
     * free seats; the price stays the per-seat fare. Infants take no seat and do not change the strip.
     */
    @Transactional(readOnly = true)
    public List<FareDay> calendar(String from, String to, LocalDate start, int days, int adults, String cabin,
                                  int children) {
        AirportPair pair = AirportPair.of(from, to);
        from = pair.from();
        to = pair.to();
        if (start == null || days < 1 || days > MAX_DAYS) {
            throw new BadRequestException("INVALID_DATE_RANGE", "start is required and days must be 1.." + MAX_DAYS);
        }
        Instant now = clock.instant();
        if (start.isBefore(LocalDate.ofInstant(now, BUSINESS_ZONE))) {
            throw new BadRequestException("INVALID_DATE_RANGE", "start must not be before today");
        }
        InternalFlightSupplier.requireAdults(adults);

        LocalDate end = start.plusDays(days);
        Map<LocalDate, BigDecimal> minByDay = new HashMap<>();
        Map<LocalDate, Integer> countByDay = new HashMap<>();
        ZoneId zone = departureZone(from);
        if (zone != null) {
            List<FlightSummary> flights = searchWindow(from, to, start.atStartOfDay(zone).toInstant(),
                    end.atStartOfDay(zone).toInstant());
            List<FlightSummary> sellable = flights.stream().filter(f -> supplier.sellable(f, now)).toList();
            Set<String> numbers = new LinkedHashSet<>();
            sellable.forEach(f -> numbers.add(f.flightNumber()));
            Map<String, List<FlightSeat>> freeByFlight = new HashMap<>();
            if (!numbers.isEmpty()) {
                for (FlightSeat s : seats.findAvailableForFlights(numbers, now)) {
                    freeByFlight.computeIfAbsent(s.getFlightNumber(), k -> new ArrayList<>()).add(s);
                }
            }
            for (FlightSummary f : sellable) {
                Map<String, CabinFare> fares = new java.util.TreeMap<>(InternalFlightSupplier.cabinFares(freeByFlight.getOrDefault(f.flightNumber(), List.of()), adults + children));
                if (cabin != null) fares.keySet().retainAll(java.util.Set.of(cabin));
                if (fares.isEmpty()) continue;
                LocalDate day = f.departureTime().atZone(zone).toLocalDate();
                if (day.isBefore(start) || !day.isBefore(end)) continue;
                BigDecimal min = fares.values().stream().map(CabinFare::price).min(BigDecimal::compareTo).orElseThrow();
                minByDay.merge(day, min, BigDecimal::min);
                countByDay.merge(day, 1, Integer::sum);
            }
        }
        List<FareDay> result = new ArrayList<>(days);
        for (LocalDate d = start; d.isBefore(end); d = d.plusDays(1)) {
            BigDecimal min = minByDay.get(d);
            result.add(min == null ? new FareDay(d, null, null, 0)
                    : new FareDay(d, min, InternalFlightSupplier.CURRENCY, countByDay.get(d)));
        }
        return result;
    }

    /** Time zone of the departure airport (the day rule of flight-service's date search); null if unknown. */
    private ZoneId departureZone(String iata) {
        try {
            ApiResponse<AirportSummary> r = airportClient.getByIata(iata);
            if (r == null || r.data() == null || r.data().timezone() == null) {
                throw new ServiceUnavailableException("Flight service returned no airport data", null);
            }
            return ZoneId.of(r.data().timezone());
        } catch (FeignException.NotFound e) {
            return null; // unknown airport: no flights, every day empty
        } catch (FeignException e) {
            throw new ServiceUnavailableException("Flight service unavailable", e);
        }
    }

    private List<FlightSummary> searchWindow(String from, String to, Instant departureFrom, Instant departureTo) {
        try {
            ApiResponse<List<FlightSummary>> r = flightClient.searchWindow(from, to, departureFrom.toString(), departureTo.toString());
            return r == null || r.data() == null ? List.of() : r.data();
        } catch (FeignException.NotFound e) {
            return List.of();
        } catch (FeignException e) {
            throw InternalFlightSupplier.searchFailure(e);
        }
    }
}
