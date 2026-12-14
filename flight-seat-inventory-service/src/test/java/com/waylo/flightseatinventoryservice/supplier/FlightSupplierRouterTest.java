package com.waylo.flightseatinventoryservice.supplier;

import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.exception.ServiceUnavailableException;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.*;
import com.waylo.flightseatinventoryservice.supplier.duffel.DuffelFlightSupplier;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Supplier routing (DUFFEL-ADAPTER-CONTRACT.md 2.1, 8): Duffel down -> INTERNAL only plus the partial flag. */
class FlightSupplierRouterTest {

    static final Instant NOW = Instant.parse("2026-12-20T09:00:00Z");
    InternalFlightSupplier internal = mock(InternalFlightSupplier.class);
    DuffelFlightSupplier duffel = mock(DuffelFlightSupplier.class);
    Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    OfferSearch search = new OfferSearch("ist", "lhr", LocalDate.of(2026, 12, 22), 1);

    @SuppressWarnings("unchecked")
    static <T> ObjectProvider<T> provider(T bean) {
        ObjectProvider<T> p = mock(ObjectProvider.class);
        when(p.getIfAvailable()).thenReturn(bean);
        return p;
    }

    static FlightOffer offer(String id, String supplier, Instant dep, String price) {
        return new FlightOffer(id, supplier, "X1", "A", "IST", "LHR", dep, dep.plusSeconds(3600), "ECONOMY", "TRY",
                new BigDecimal(price), 1, NOW.plusSeconds(600), 1, new BigDecimal(price), null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null);
    }

    @Test
    void mergesAndSortsByDepartureThenPrice() {
        Instant dep = NOW.plusSeconds(86400);
        when(internal.searchOffers(any())).thenReturn(List.of(offer("i1", "INTERNAL", dep, "900.00")));
        when(duffel.searchOffers(any())).thenReturn(List.of(offer("DFL.a.b", "DUFFEL", dep, "800.00"),
                offer("DFL.c.d", "DUFFEL", dep.minusSeconds(60), "950.00")));
        FlightSupplierRouter router = new FlightSupplierRouter(internal, provider(duffel), clock, 1000);
        FlightSupplierRouter.SearchResult r = router.search(search);
        assertFalse(r.partial());
        assertEquals(List.of("DFL.c.d", "DFL.a.b", "i1"), r.offers().stream().map(FlightOffer::offerId).toList());
        verify(duffel).searchOffers(argThat(s -> s.from().equals("IST") && s.to().equals("LHR")));
    }

    @Test
    void duffelFailureKeepsInternalOffersAndFlagsPartial() {
        when(internal.searchOffers(any())).thenReturn(List.of(offer("i1", "INTERNAL", NOW.plusSeconds(86400), "900.00")));
        when(duffel.searchOffers(any())).thenThrow(new ServiceUnavailableException("SUPPLIER_UNAVAILABLE", "down", null));
        FlightSupplierRouter router = new FlightSupplierRouter(internal, provider(duffel), clock, 1000);
        FlightSupplierRouter.SearchResult r = router.search(search);
        assertTrue(r.partial());
        assertEquals(1, r.offers().size());
    }

    @Test
    void duffelResultsAreCachedForTwoMinutes() {
        when(internal.searchOffers(any())).thenReturn(List.of());
        when(duffel.searchOffers(any())).thenReturn(List.of());
        FlightSupplierRouter router = new FlightSupplierRouter(internal, provider(duffel), clock, 1000);
        router.search(search);
        router.search(search);
        verify(duffel, times(1)).searchOffers(any());
    }

    @Test
    void withoutAdapterEverythingIsInternal() {
        when(internal.searchOffers(any())).thenReturn(List.of());
        FlightSupplierRouter router = new FlightSupplierRouter(internal, provider(null), clock, 1000);
        assertFalse(router.search(search).partial());
        assertFalse(router.duffelActive());
        UUID id = UUID.randomUUID();
        router.confirm(id);
        verify(internal).issueTicket(id);
        assertEquals("INVALID_OFFER", assertThrows(BusinessRuleException.class,
                () -> router.getOffer("DFL.a.b", 1)).getRuleCode());
    }

    @Test
    void offerAndHoldRoutedByPrefixAndStoredHold() {
        FlightSupplierRouter router = new FlightSupplierRouter(internal, provider(duffel), clock, 1000);
        router.getOffer("DFL.a.b", 1);
        // D115: the router re-prices for the whole party (children and infants: none here)
        verify(duffel).getOffer("DFL.a.b", 1, 0, 0);
        router.getOffer("abc.def", 2);
        verify(internal).getOffer("abc.def", 2, 0, 0);
        // D112: Duffel sells 1..9 adults
        router.getOffer("DFL.a.b", 2);
        verify(duffel).getOffer("DFL.a.b", 2, 0, 0);
        assertEquals("PASSENGER_COUNT_UNSUPPORTED",
                assertThrows(BusinessRuleException.class, () -> router.getOffer("DFL.a.b", 10)).getRuleCode());

        UUID duffelHold = UUID.randomUUID();
        when(duffel.owns(duffelHold)).thenReturn(true);
        router.release(duffelHold);
        verify(duffel).cancel(duffelHold);
        UUID internalHold = UUID.randomUUID();
        router.release(internalHold);
        verify(internal).cancel(internalHold);
    }

    @Test
    void moreThanNineAdultsSkipsDuffel() {
        when(internal.searchOffers(any())).thenReturn(List.of());
        FlightSupplierRouter router = new FlightSupplierRouter(internal, provider(duffel), clock, 1000);
        router.search(new OfferSearch("IST", "LHR", LocalDate.of(2026, 12, 22), 10));
        verify(duffel, never()).searchOffers(any());
    }

    @Test
    void twoAdultsBusinessGoToDuffelAndTheCacheKeyHasAdultsAndCabin() {
        when(internal.searchOffers(any())).thenReturn(List.of());
        when(duffel.searchOffers(any())).thenReturn(List.of());
        FlightSupplierRouter router = new FlightSupplierRouter(internal, provider(duffel), clock, 1000);
        router.search(new OfferSearch("IST", "LHR", LocalDate.of(2026, 12, 22), 2, "business"));
        router.search(new OfferSearch("IST", "LHR", LocalDate.of(2026, 12, 22), 2, "BUSINESS"));
        router.search(new OfferSearch("IST", "LHR", LocalDate.of(2026, 12, 22), 2, "ECONOMY"));
        router.search(new OfferSearch("IST", "LHR", LocalDate.of(2026, 12, 22), 1, "BUSINESS"));
        verify(duffel, times(1)).searchOffers(argThat(s -> s.adults() == 2 && "BUSINESS".equals(s.cabin())));
        verify(duffel, times(1)).searchOffers(argThat(s -> s.adults() == 2 && "ECONOMY".equals(s.cabin())));
        verify(duffel, times(1)).searchOffers(argThat(s -> s.adults() == 1 && "BUSINESS".equals(s.cabin())));
    }

    @Test
    void unknownCabinIsRejected() {
        assertEquals("INVALID_CABIN", assertThrows(BusinessRuleException.class,
                () -> new OfferSearch("IST", "LHR", LocalDate.of(2026, 12, 22), 1, "LUXURY")).getRuleCode());
    }

    @Test
    void internalOfferHasNoExtrasAndTakesNoBags() {
        FlightSupplierRouter router = new FlightSupplierRouter(internal, provider(duffel), clock, 1000);
        assertThrows(com.waylo.flightseatinventoryservice.exception.ResourceNotFoundException.class,
                () -> router.extras("abc.def"));
        HoldCommand c = new HoldCommand("abc.def", null, "Ali", "Kaya", UUID.randomUUID(), "k-bags", "o", "TCKN",
                "10000000146", null, null, null, null, null, null, null, null, null, null,
                List.of(new BagChoice("ase_1", 1)));
        assertEquals("EXTRAS_NOT_AVAILABLE", assertThrows(BusinessRuleException.class, () -> router.hold(c)).getRuleCode());
    }

    // ---------- SEAT-MAP-CONTRACT.md 6.2, 6.3: INTERNAL offers ----------

    @Test
    void internalOfferHasNoSeatMap() {
        FlightSupplierRouter router = new FlightSupplierRouter(internal, provider(duffel), clock, 1000);
        var e = assertThrows(com.waylo.flightseatinventoryservice.exception.ResourceNotFoundException.class,
                () -> router.seatMap("i1.sig"));
        assertEquals("SEAT_MAP_NOT_AVAILABLE", e.getCode());
        verify(duffel, never()).seatMap(any());
    }

    @Test
    void duffelOfferWithoutAdapterHasNoSeatMap() {
        FlightSupplierRouter router = new FlightSupplierRouter(internal, provider(null), clock, 1000);
        assertEquals("SEAT_MAP_NOT_AVAILABLE", assertThrows(
                com.waylo.flightseatinventoryservice.exception.ResourceNotFoundException.class,
                () -> router.seatMap("DFL.a.b")).getCode());
    }

    @Test
    void duffelSeatMapIsDelegated() {
        SeatMap map = new SeatMap("DFL.a.b", "TRY", List.of());
        when(duffel.seatMap("DFL.a.b")).thenReturn(map);
        FlightSupplierRouter router = new FlightSupplierRouter(internal, provider(duffel), clock, 1000);
        assertSame(map, router.seatMap("DFL.a.b"));
    }

    @Test
    void internalHoldWithSeatsIsSeatsNotSupported() {
        FlightSupplierRouter router = new FlightSupplierRouter(internal, provider(duffel), clock, 1000);
        HoldCommand c = new HoldCommand("i1.sig", null, "Ali", "Kaya", UUID.randomUUID(), "k", null, "TCKN",
                "10000000146", null, null, null, null, null, null, null, null, List.of(new SeatChoice(0, "12A")));
        BusinessRuleException e = assertThrows(BusinessRuleException.class, () -> router.hold(c));
        assertEquals("SEATS_NOT_SUPPORTED", e.getRuleCode());
        verify(internal, never()).hold(any());
    }

    @Test
    void duffelHoldWithSeatsGoesToDuffel() {
        HoldCommand c = new HoldCommand("DFL.a.b", null, "Ali", "Kaya", UUID.randomUUID(), "k", null, null,
                null, null, null, null, null, null, null, null, null, List.of(new SeatChoice(0, "12A")));
        FlightSupplierRouter router = new FlightSupplierRouter(internal, provider(duffel), clock, 1000);
        router.hold(c);
        verify(duffel).hold(c);
    }
}
