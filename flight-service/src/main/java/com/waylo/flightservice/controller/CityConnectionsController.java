package com.waylo.flightservice.controller;

import com.waylo.flightservice.domain.Airport;
import com.waylo.flightservice.domain.Flight;
import com.waylo.flightservice.domain.FlightStatus;
import com.waylo.flightservice.dto.ApiResponse;
import com.waylo.flightservice.repository.AirportRepository;
import com.waylo.flightservice.repository.FlightRepository;
import com.waylo.flightservice.util.PlaceNames;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

/**
 * TRIP-BUDGET-CONTRACT (D141): the own flights of one city on two days, for the seat service's cheapest-per-city answer:
 * out = leaving the city's airports on outDate (local day of the departure airport), back = arriving at them, leaving on
 * backDate. Two queries whatever the number of destinations. Schedule data, public like the flight search.
 */
@RestController
public class CityConnectionsController {

    /** One flight with the cities and the arrival airport's zone (to judge a same-day arrival). */
    public record CityFlight(String flightNumber, String airline, String fromCode, String fromCity, String toCode, String toCity,
                             Instant departureTime, Instant arrivalTime, String arrivalTimezone, String departureTimezone,
                             String status) { }

    public record Connections(List<CityFlight> out, List<CityFlight> back) { }

    private final AirportRepository airports;
    private final FlightRepository flights;

    public CityConnectionsController(AirportRepository airports, FlightRepository flights) {
        this.airports = airports;
        this.flights = flights;
    }

    @GetMapping("/api/flights/city-connections")
    @Transactional(readOnly = true)
    public ApiResponse<Connections> connections(@RequestParam String city,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate outDate,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate backDate) {
        List<Airport> home = airports.findAllByOrderByIataCodeAsc().stream().filter(a -> PlaceNames.matches(a.getCity(), city)).toList();
        if (home.isEmpty() || backDate.isBefore(outDate)) return ApiResponse.of(new Connections(List.of(), List.of()));
        ZoneId zone = ZoneId.of(home.get(0).getTimezone());
        List<String> codes = home.stream().map(Airport::getIataCode).toList();
        List<CityFlight> out = flights.departuresFrom(codes, outDate.atStartOfDay(zone).toInstant(),
                outDate.plusDays(1).atStartOfDay(zone).toInstant(), FlightStatus.CANCELLED).stream().map(CityConnectionsController::of).toList();
        // the way back leaves on backDate in the zone of its own departure airport: a one day wider window, filtered here
        List<CityFlight> back = flights.arrivalsAt(codes, backDate.minusDays(1).atStartOfDay(zone).toInstant(),
                backDate.plusDays(2).atStartOfDay(zone).toInstant(), FlightStatus.CANCELLED).stream().map(CityConnectionsController::of)
                .filter(f -> f.departureTime().atZone(ZoneId.of(f.departureTimezone())).toLocalDate().equals(backDate)).toList();
        return ApiResponse.of(new Connections(out, back));
    }

    private static CityFlight of(Flight f) {
        Airport d = f.getDepartureAirport();
        Airport a = f.getArrivalAirport();
        return new CityFlight(f.getFlightNumber(), f.getAirline(), d.getIataCode(), d.getCity(), a.getIataCode(), a.getCity(),
                f.getDepartureTime(), f.getArrivalTime(), a.getTimezone(), d.getTimezone(), f.getStatus().name());
    }
}
