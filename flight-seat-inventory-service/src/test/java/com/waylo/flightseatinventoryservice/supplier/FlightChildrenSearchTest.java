package com.waylo.flightseatinventoryservice.supplier;

import com.waylo.flightseatinventoryservice.client.FlightClient;
import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.repository.FlightSeatRepository;
import com.waylo.flightseatinventoryservice.repository.SeatHoldRepository;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FlightOffer;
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

import static com.waylo.flightseatinventoryservice.supplier.InternalFlightSupplierTest.flight;
import static com.waylo.flightseatinventoryservice.supplier.InternalFlightSupplierTest.seat;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** FLIGHT-CHILDREN-CONTRACT.md 1: party validation and INTERNAL seat count and pricing for children and infants. */
class FlightChildrenSearchTest {

    static final Instant NOW = InternalFlightSupplierTest.NOW;
    static final LocalDate DAY = LocalDate.parse("2026-11-04");

    FlightSeatRepository seats = mock(FlightSeatRepository.class);
    SeatHoldRepository holds = mock(SeatHoldRepository.class);
    FlightClient client = mock(FlightClient.class);
    OfferCodec codec = new OfferCodec("test-secret");
    InternalFlightSupplier supplier;

    @BeforeEach
    void setUp() {
        supplier = new InternalFlightSupplier(seats, holds, client, codec, Clock.fixed(NOW, ZoneOffset.UTC), 10, 15, 120, 75);
        when(client.getSummary("TK100")).thenReturn(ApiResponse.of(flight(NOW.plus(Duration.ofDays(3)), "SCHEDULED")));
        when(client.search("IST", "ESB", DAY.toString()))
                .thenReturn(ApiResponse.of(List.of(flight(NOW.plus(Duration.ofDays(3)), "SCHEDULED"))));
        when(seats.findAvailable("TK100", NOW))
                .thenReturn(List.of(seat("1A", "150.00"), seat("1B", "150.00"), seat("1C", "175.00")));
    }

    String offer(String price) {
        return codec.encode("TK100", "ECONOMY", new BigDecimal(price), "TRY", NOW.plus(Duration.ofMinutes(5)));
    }

    static String invalid(Runnable r) {
        return assertThrows(BusinessRuleException.class, r::run).getRuleCode();
    }

    @Test
    void partyOutOfRangeIsInvalidPassengers() {
        assertEquals("INVALID_PASSENGERS", invalid(() -> new OfferSearch("IST", "ESB", DAY, 1, null, List.of(1), null)));
        assertEquals("INVALID_PASSENGERS", invalid(() -> new OfferSearch("IST", "ESB", DAY, 1, null, List.of(18), null)));
        assertEquals("INVALID_PASSENGERS", invalid(() -> new OfferSearch("IST", "ESB", DAY, 1, null, null, List.of(2))));
        assertEquals("INVALID_PASSENGERS", invalid(() -> new OfferSearch("IST", "ESB", DAY, 1, null, null, List.of(0, 1))));
        assertEquals("INVALID_PASSENGERS", invalid(() -> new OfferSearch("IST", "ESB", DAY, 2, null,
                List.of(2, 3, 4, 5, 6, 7, 8, 9), null)));
        assertEquals("INVALID_PASSENGERS", invalid(() -> new OfferSearch("IST", "ESB", DAY, 1, null,
                List.of(2, 3, 4, 5, 6, 7, 8, 9, 10), null)));
        OfferSearch ok = new OfferSearch("IST", "ESB", DAY, 2, null, List.of(8, 4), List.of(1));
        assertEquals(4, ok.seated());
        assertEquals(2, ok.children());
        assertEquals(1, ok.infants());
        assertEquals("Yolcu sayısı veya yaşları geçersiz.", assertThrows(BusinessRuleException.class,
                () -> new OfferSearch("IST", "ESB", DAY, 1, null, List.of(1), null)).getMessage());
    }

    @Test
    void childPaysTheChildFareAndTakesASeatInfantPaysNothing() {
        FlightOffer o = supplier.searchOffers(new OfferSearch("IST", "ESB", DAY, 1, null, List.of(8), List.of(1))).get(0);
        assertEquals(1, o.adults());
        assertEquals(1, o.children());
        assertEquals(1, o.infants());
        assertEquals(new BigDecimal("150.00"), o.totalAmount()); // the 2nd cheapest seat: 2 seats for 1 adult + 1 child
        assertEquals(new BigDecimal("112.50"), o.childFare()); // D124: 75 %
        assertEquals(new BigDecimal("262.50"), o.groupTotal()); // 150.00 + 112.50, the infant pays 0
    }

    @Test
    void offersNeedSeatsForAdultsAndChildrenOnly() {
        // 3 free seats: 2 adults + 1 child fit, the 2 infants take no seat
        FlightOffer o = supplier.searchOffers(new OfferSearch("IST", "ESB", DAY, 2, null, List.of(5), List.of(0, 1))).get(0);
        assertEquals(new BigDecimal("175.00"), o.totalAmount());
        assertEquals(new BigDecimal("131.25"), o.childFare());
        assertEquals(new BigDecimal("481.25"), o.groupTotal()); // 2 x 175.00 + 131.25
        assertTrue(supplier.searchOffers(new OfferSearch("IST", "ESB", DAY, 2, null, List.of(5, 6), null)).isEmpty());
    }

    @Test
    void teensAreChildrenUpTo17() {
        // FLIGHT-CHILDREN-CONTRACT.md 7 (D119): childAges 2..17, 18 is no child
        for (int age = 12; age <= 17; age++) {
            assertEquals(1, new OfferSearch("IST", "ESB", DAY, 1, null, List.of(age), null).children());
        }
        assertEquals(1, new OfferSearch("IST", "ESB", DAY, 1, null, List.of(2), null).children());
        assertEquals("INVALID_PASSENGERS", invalid(() -> new OfferSearch("IST", "ESB", DAY, 1, null, List.of(18), null)));
        assertEquals("INVALID_PASSENGERS", invalid(() -> new OfferSearch("IST", "ESB", DAY, 1, null, List.of(14, 18), null)));
    }

    @Test
    void teenChildPaysTheChildFareAndTakesASeat() {
        FlightOffer o = supplier.searchOffers(new OfferSearch("IST", "ESB", DAY, 1, null, List.of(15), null)).get(0);
        assertEquals(1, o.adults());
        assertEquals(1, o.children());
        assertEquals(new BigDecimal("150.00"), o.totalAmount());
        assertEquals(new BigDecimal("262.50"), o.groupTotal());
        // 3 free seats: 1 adult + 3 teens do not fit
        assertTrue(supplier.searchOffers(new OfferSearch("IST", "ESB", DAY, 1, null, List.of(13, 15, 17), null)).isEmpty());
    }

    @Test
    void oneTypePartyIsUnchanged() {
        FlightOffer o = supplier.searchOffers(new OfferSearch("IST", "ESB", DAY, 2)).get(0);
        assertEquals(0, o.children());
        assertEquals(0, o.infants());
        assertEquals(new BigDecimal("300.00"), o.groupTotal());
        assertEquals(new BigDecimal("112.50"), o.childFare()); // INTERNAL: always filled
    }

    @Test
    void repricingCountsChildrenAsSeats() {
        FlightOffer o = supplier.getOffer(offer("175.00"), 1, 2, 1);
        assertEquals(new BigDecimal("437.50"), o.groupTotal()); // 175.00 + 2 x 131.25
        assertEquals(new BigDecimal("175.00"), o.totalAmount());
        assertEquals(2, o.children());
        assertEquals(1, o.infants());
    }
}
