package com.waylo.flightseatinventoryservice.supplier;

import com.waylo.flightseatinventoryservice.client.FlightClient;
import com.waylo.flightseatinventoryservice.domain.FlightSeat;
import com.waylo.flightseatinventoryservice.domain.SeatHold;
import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.exception.ConflictException;
import com.waylo.flightseatinventoryservice.repository.FlightSeatRepository;
import com.waylo.flightseatinventoryservice.repository.SeatHoldRepository;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FlightHold;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FlightOffer;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.HoldCommand;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.OfferSearch;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static com.waylo.flightseatinventoryservice.supplier.InternalFlightSupplierTest.flight;
import static com.waylo.flightseatinventoryservice.supplier.InternalFlightSupplierTest.seat;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/** FLIGHT-CHILDREN-CONTRACT.md 8 (D124): child fare 75 % on INTERNAL flights, per child HALF_UP, hold per type. */
class ChildFareTest {

    static final Instant NOW = InternalFlightSupplierTest.NOW;
    static final LocalDate DAY = LocalDate.parse("2026-11-04");
    static final UUID USER = UUID.randomUUID();

    FlightSeatRepository seats = mock(FlightSeatRepository.class);
    SeatHoldRepository holds = mock(SeatHoldRepository.class);
    FlightClient client = mock(FlightClient.class);
    OfferCodec codec = new OfferCodec("test-secret");
    FlightSeat seat;

    InternalFlightSupplier supplier(int percent) {
        return new InternalFlightSupplier(seats, holds, client, codec, Clock.fixed(NOW, ZoneOffset.UTC), 10, 15, 120, percent);
    }

    @BeforeEach
    void setUp() {
        seat = seat("12A", "150.00");
        when(client.getSummary("TK100")).thenReturn(ApiResponse.of(flight(NOW.plus(Duration.ofDays(3)), "SCHEDULED")));
        when(client.search("IST", "ESB", DAY.toString()))
                .thenReturn(ApiResponse.of(List.of(flight(NOW.plus(Duration.ofDays(3)), "SCHEDULED"))));
        when(holds.findByIdempotencyKey(anyString())).thenReturn(Optional.empty());
        when(holds.saveAndFlush(any(SeatHold.class))).thenAnswer(i -> i.getArgument(0));
        when(seats.saveAndFlush(any(FlightSeat.class))).thenAnswer(i -> i.getArgument(0));
        when(seats.findForUpdate("TK100", "12A")).thenReturn(Optional.of(seat));
    }

    String offer(String price) {
        return codec.encode("TK100", "ECONOMY", new BigDecimal(price), "TRY", NOW.plus(Duration.ofMinutes(5)));
    }

    HoldCommand cmd(String offerId, String key, String type) {
        return new HoldCommand(offerId, "12A", "Ali", "Yilmaz", USER, key, "order-1", "TCKN", "10000000146", "TR",
                null, null, null, null, null, null, null, null, null, null, type);
    }

    @Test
    void childFareRoundsHalfUpToTheKurus() {
        InternalFlightSupplier s = supplier(75);
        assertEquals(new BigDecimal("1274.25"), s.childFare(new BigDecimal("1699.00")));
        assertEquals(new BigDecimal("74.99"), s.childFare(new BigDecimal("99.99"))); // 74.9925
        assertEquals(new BigDecimal("25.00"), s.childFare(new BigDecimal("33.33"))); // 24.9975
        assertEquals(new BigDecimal("0.05"), s.childFare(new BigDecimal("0.06"))); // 0.045 HALF_UP, not HALF_EVEN 0.04
        assertEquals(new BigDecimal("1.00"), s.childFare(new BigDecimal("1.33"))); // 0.9975
    }

    @Test
    void partyTotalRoundsPerChildNeverOnTheSum() {
        when(seats.findAvailable("TK100", NOW)).thenReturn(List.of(seat("1A", "0.06"), seat("1B", "0.06"),
                seat("1C", "0.06"), seat("1D", "0.06")));
        FlightOffer o = supplier(75).searchOffers(new OfferSearch("IST", "ESB", DAY, 1, null, List.of(5, 8, 15), null)).get(0);
        assertEquals(new BigDecimal("0.06"), o.totalAmount());
        assertEquals(new BigDecimal("0.05"), o.childFare());
        assertEquals(new BigDecimal("0.21"), o.groupTotal()); // 0.06 + 3 x 0.05, not 0.06 + round(0.135) = 0.20
    }

    @Test
    void partyTotalTwoAdultsTwoChildrenAndAnInfant() {
        when(seats.findAvailable("TK100", NOW)).thenReturn(List.of(seat("1A", "1699.00"), seat("1B", "1699.00"),
                seat("1C", "1699.00"), seat("1D", "1699.00")));
        FlightOffer o = supplier(75).searchOffers(new OfferSearch("IST", "ESB", DAY, 2, null, List.of(8, 15), List.of(1))).get(0);
        assertEquals(new BigDecimal("1699.00"), o.totalAmount());
        assertEquals(new BigDecimal("1274.25"), o.childFare());
        assertEquals(new BigDecimal("5946.50"), o.groupTotal()); // 2 x 1699.00 + 2 x 1274.25 + 0
    }

    @Test
    void percentageComesFromTheSetting() {
        when(seats.findAvailable("TK100", NOW)).thenReturn(List.of(seat("1A", "150.00"), seat("1B", "150.00")));
        FlightOffer half = supplier(50).searchOffers(new OfferSearch("IST", "ESB", DAY, 1, null, List.of(8), null)).get(0);
        assertEquals(new BigDecimal("75.00"), half.childFare());
        assertEquals(new BigDecimal("225.00"), half.groupTotal());
        FlightOffer full = supplier(100).searchOffers(new OfferSearch("IST", "ESB", DAY, 1, null, List.of(8), null)).get(0);
        assertEquals(new BigDecimal("150.00"), full.childFare());
        assertEquals(new BigDecimal("300.00"), full.groupTotal());
        assertEquals(new BigDecimal("1.50"), supplier(1).childFare(new BigDecimal("150.00")));
        assertThrows(IllegalStateException.class, () -> supplier(0));
        assertThrows(IllegalStateException.class, () -> supplier(101));
    }

    @Test
    void childHoldIsChargedTheChildFareAdultHoldTheAdultFare() {
        FlightHold child = supplier(75).hold(cmd(offer("150.00"), "k1", "CHILD"));
        assertEquals(new BigDecimal("112.50"), child.totalAmount());
        assertEquals("HELD", child.status());
        seat.setAvailable(true);
        seat.setReservationId(null);
        assertEquals(new BigDecimal("150.00"), supplier(75).hold(cmd(offer("150.00"), "k2", "ADULT")).totalAmount());
        seat.setAvailable(true);
        seat.setReservationId(null);
        assertEquals(new BigDecimal("150.00"), supplier(75).hold(cmd(offer("150.00"), "k3", "adult")).totalAmount());
    }

    @Test
    void holdWithoutTypeIsAnAdult() {
        // an old package-booking sends no passengerType
        FlightHold h = supplier(75).hold(cmd(offer("150.00"), "k1", null));
        assertEquals(new BigDecimal("150.00"), h.totalAmount());
        assertEquals("ADULT", new HoldCommand(offer("150.00"), "12A", "Ali", "Yilmaz", USER, "k", "o", "TCKN",
                "10000000146", "TR").passengerType());
    }

    @Test
    void childHoldOfCheaperSeatIsChildFareOfTheSignedFare() {
        // seat costs 150.00, signed adult fare 175.00: the child pays 75 % of 175.00
        assertEquals(new BigDecimal("131.25"), supplier(75).hold(cmd(offer("175.00"), "k1", "CHILD")).totalAmount());
    }

    @Test
    void childHoldOfDearerSeatIsStillFareChanged() {
        seat.setPrice(new BigDecimal("175.00"));
        assertEquals("FARE_CHANGED", assertThrows(ConflictException.class,
                () -> supplier(75).hold(cmd(offer("150.00"), "k1", "CHILD"))).getCode());
        assertTrue(seat.isAvailable());
    }

    @Test
    void infantHoldIsRefusedWithoutTouchingASeat() {
        BusinessRuleException ex = assertThrows(BusinessRuleException.class,
                () -> supplier(75).hold(cmd(offer("150.00"), "k1", "INFANT")));
        assertEquals("INFANT_TAKES_NO_SEAT", ex.getRuleCode());
        assertTrue(seat.isAvailable());
        verify(holds, never()).saveAndFlush(any(SeatHold.class));
    }

    @Test
    void unknownTypeIsRefusedNeverAChild() {
        for (String t : List.of("TEEN", "CHILDREN", "C", "SENIOR")) {
            assertEquals("INVALID_PASSENGER_TYPE", assertThrows(BusinessRuleException.class,
                    () -> cmd(offer("150.00"), "k1", t)).getRuleCode());
        }
        assertTrue(seat.isAvailable());
    }
}
