package com.waylo.flightseatinventoryservice.supplier;

import com.waylo.flightseatinventoryservice.client.FlightClient;
import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.dto.CityConnections;
import com.waylo.flightseatinventoryservice.repository.FlightSeatRepository;
import com.waylo.flightseatinventoryservice.repository.SeatHoldRepository;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FlightOffer;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.OfferSearch;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;

import static com.waylo.flightseatinventoryservice.supplier.InternalFlightSupplierTest.flight;
import static com.waylo.flightseatinventoryservice.supplier.InternalFlightSupplierTest.seat;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * TRIP-BUDGET-CONTRACT (D141) hog's addition: the party total on a trip-ideas line equals, to the kuruş, what the
 * cart's offer search gives for the same flight and party (adults, a 75 % child, a free lap infant).
 */
class CityFareCartTest {

    static final Instant NOW = InternalFlightSupplierTest.NOW;
    static final LocalDate DAY = LocalDate.parse("2026-11-04");

    @Test
    void listLineEqualsTheCartOfferForThreeParties() {
        FlightSeatRepository seats = mock(FlightSeatRepository.class);
        FlightClient client = mock(FlightClient.class);
        Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
        InternalFlightSupplier supplier = new InternalFlightSupplier(seats, mock(SeatHoldRepository.class), client,
                new OfferCodec("test-secret"), clock, 10, 15, 120, 75);
        Instant dep = NOW.plus(Duration.ofDays(3));
        when(client.getSummary("TK100")).thenReturn(ApiResponse.of(flight(dep, "SCHEDULED")));
        when(client.search("IST", "ESB", DAY.toString())).thenReturn(ApiResponse.of(List.of(flight(dep, "SCHEDULED"))));
        List<com.waylo.flightseatinventoryservice.domain.FlightSeat> free =
                List.of(seat("1A", "150.33"), seat("1B", "150.33"), seat("1C", "150.33"), seat("1D", "175.00"));
        when(seats.findAvailable("TK100", NOW)).thenReturn(free);
        when(seats.findAvailableForFlights(anyList(), any())).thenReturn(free);
        CityConnections.CityFlight f = new CityConnections.CityFlight("TK100", "THY", "IST", "İstanbul", "ESB", "Ankara",
                dep, dep.plus(Duration.ofHours(1)), "Europe/Istanbul", "Europe/Istanbul", "SCHEDULED");
        when(client.cityConnections(any(), any(), any())).thenReturn(ApiResponse.of(new CityConnections(List.of(f), List.of(f))));
        CityFareService list = new CityFareService(client, seats, supplier, clock);

        record Party(int adults, List<Integer> children, List<Integer> infants) { }
        for (Party p : List.of(new Party(1, List.of(), List.of()), new Party(2, List.of(8), List.of(1)),
                new Party(1, List.of(5, 11), List.of()))) {
            CityFareService.Leg line = list.cheapest("İstanbul", DAY, DAY.plusDays(2), p.adults(), p.children().size()).get(0).out();
            FlightOffer cart = supplier.searchOffers(new OfferSearch("IST", "ESB", DAY, p.adults(), null, p.children(),
                    p.infants().isEmpty() ? null : p.infants())).get(0);
            assertEquals(0, cart.groupTotal().compareTo(line.groupTotal()), "party " + p + ": " + cart.groupTotal() + " vs " + line.groupTotal());
            assertEquals(0, cart.totalAmount().compareTo(line.adultFare()));
        }
    }
}
