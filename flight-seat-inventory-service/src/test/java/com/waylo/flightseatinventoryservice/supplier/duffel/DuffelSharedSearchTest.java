package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.client.SupplierLedgerClient;
import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.exception.ConflictException;
import com.waylo.flightseatinventoryservice.repository.SupplierHoldRepository;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FlightHold;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FlightOffer;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.HoldCommand;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.OfferSearch;
import com.waylo.flightseatinventoryservice.supplier.fx.TcmbFxService;
import com.waylo.flightseatinventoryservice.domain.SupplierHold;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/**
 * i2-4 (Gamze): two customers, one cached search. Once one offer of an offer request is booked Duffel refuses every other
 * offer of it ("offer_request_already_booked"). The dead offers are never offered again, the error is an expired offer,
 * and the same flight is searched again by itself.
 */
class DuffelSharedSearchTest {

    static final Instant NOW = Instant.parse("2026-12-20T09:00:00Z");
    static final TcmbFxService.Rate USD = new TcmbFxService.Rate("USD", new BigDecimal("51.046800"), LocalDate.of(2026, 12, 8));
    static final OfferSearch SEARCH = new OfferSearch("IST", "LHR", LocalDate.of(2026, 12, 22), 1);

    FakeDuffelTransport transport = new FakeDuffelTransport();
    TcmbFxService fx = mock(TcmbFxService.class);
    SupplierHoldRepository holds = mock(SupplierHoldRepository.class);
    Map<UUID, SupplierHold> db = new HashMap<>();
    DuffelFlightSupplier supplier;

    @BeforeEach
    void setUp() {
        supplier = new DuffelFlightSupplier(new DuffelClient(transport, 8000), fx, new DuffelOfferCodec("test-secret"), holds,
                mock(SupplierLedgerClient.class), mock(com.waylo.flightseatinventoryservice.client.PackageTicketingClient.class),
                Clock.fixed(NOW, ZoneOffset.UTC), BigDecimal.ZERO, 10, 15, 120);
        when(fx.rate("USD")).thenReturn(Optional.of(USD));
        when(holds.saveAndFlush(any(SupplierHold.class))).thenAnswer(i -> { SupplierHold h = i.getArgument(0); db.put(h.getId(), h); return h; });
        when(holds.findByIdempotencyKey(anyString())).thenReturn(Optional.empty());
    }

    private FlightOffer dear(List<FlightOffer> offers) {
        return offers.stream().filter(o -> o.flightNumber().endsWith("2")).findFirst().orElseThrow();
    }

    private HoldCommand cmd(String offerId) {
        return new HoldCommand(offerId, null, "Gamze", "Kaya", UUID.randomUUID(), "key-" + offerId.hashCode(), UUID.randomUUID().toString(),
                null, null, null, "FEMALE", LocalDate.of(1990, 1, 2), "gamze@example.com", "+905321234567", "U1234567", "TR",
                LocalDate.of(2030, 1, 1));
    }

    @Test
    void requestBookedIsAnExpiredOfferNeverPassengerData() {
        RuntimeException e = DuffelErrors.map(DuffelClient.error(422, FakeDuffelTransport.fixture("error_request_booked.json")));
        assertInstanceOf(ConflictException.class, e);
        assertEquals("OFFER_EXPIRED", ((ConflictException) e).getCode());
    }

    @Test
    void aRefusedHoldOrderIsNoPassengerProblem() {
        // 01.01 live: BA0117 in Duffel test mode answered invalid_order_create_type; it was shown as "passenger data not accepted"
        assertTrue(DuffelErrors.holdNotOffered(DuffelClient.error(422, FakeDuffelTransport.fixture("error_hold_not_offered.json"))));
        assertFalse(DuffelErrors.holdNotOffered(DuffelClient.error(422, FakeDuffelTransport.fixture("error_validation_pointer.json"))));
    }

    @Test
    void validationErrorNamesPassengerAndField() {
        RuntimeException e = DuffelErrors.map(DuffelClient.error(422, FakeDuffelTransport.fixture("error_validation_pointer.json")),
                List.of("ADULT", "ADULT", "INFANT"));
        assertEquals("PASSENGER_DATA_INVALID", ((BusinessRuleException) e).getRuleCode());
        assertTrue(e.getMessage().contains("Yolcu 3 (bebek): doğum tarihi"), e.getMessage());
        assertEquals("Yolcu 1: ad", DuffelErrors.passengerField("/data/passengers/0/given_name", List.of()));
        assertEquals("Yolcu 2 (çocuk): belge numarası",
                DuffelErrors.passengerField("/data/passengers/1/identity_documents/0/unique_identifier", List.of("ADULT", "CHILD")));
    }

    @Test
    void aBookedRequestKillsItsOtherOffersForEveryone() {
        transport.on("POST /air/offer_requests", 201, "offer_request.json");
        List<FlightOffer> offers = supplier.searchOffers(SEARCH);
        assertFalse(supplier.isDead(dear(offers).offerId()));
        supplier.lineage.markUsed("off_cheap"); // customer A got a ticket on the cheap offer of the same search
        assertTrue(supplier.isDead(dear(offers).offerId()));
        assertEquals("OFFER_EXPIRED", assertThrows(ConflictException.class, () -> supplier.getOffer(dear(offers).offerId())).getCode());
    }

    @Test
    void theSameFlightAtTheSamePriceIsTakenSilently() {
        // the fake answers queued ones in order and repeats the last
        transport.on("POST /air/offer_requests", 201, "offer_request.json");
        transport.on("POST /air/offer_requests", 201, "offer_request_again_same.json");
        FlightOffer old = dear(supplier.searchOffers(SEARCH));
        supplier.lineage.markUsed("off_cheap");
        transport.on("GET /air/offers/off_dear2", 200, "offer_dear2.json");
        FlightHold h = supplier.hold(cmd(old.offerId()));
        assertNotNull(h);
        assertEquals("off_dear2", db.values().iterator().next().getDuffelOfferId());
        DuffelFlightSupplier.Refind r = supplier.refind(old.offerId());
        assertEquals(DuffelFlightSupplier.RefindKind.SAME, r.kind());
    }

    @Test
    void aLowerPriceGoesOnWithoutAskingAndIsHeldLower() {
        // hog 01.01: cheaper or equal goes on, the customer pays the lower price; only dearer asks
        transport.on("POST /air/offer_requests", 201, "offer_request.json");
        transport.on("POST /air/offer_requests", 201, "offer_request_again_cheaper.json");
        FlightOffer old = dear(supplier.searchOffers(SEARCH));
        supplier.lineage.markUsed("off_cheap");
        transport.on("GET /air/offers/off_dear4", 200, "offer_dear4.json");
        FlightHold h = supplier.hold(cmd(old.offerId()));
        assertNotNull(h);
        SupplierHold stored = db.values().iterator().next();
        assertEquals("off_dear4", stored.getDuffelOfferId());
        assertTrue(stored.getTotalAmount().compareTo(old.groupTotal()) < 0, stored.getTotalAmount() + " < " + old.groupTotal());
        DuffelFlightSupplier.Refind r = supplier.refind(old.offerId());
        assertEquals(DuffelFlightSupplier.RefindKind.SAME, r.kind());
        assertTrue(r.newTotal().compareTo(r.oldTotal()) < 0);
    }

    @Test
    void anotherPriceAsksAndAVanishedFlightSaysSo() {
        transport.on("POST /air/offer_requests", 201, "offer_request.json");
        transport.on("POST /air/offer_requests", 201, "offer_request_again_dearer.json");
        FlightOffer old = dear(supplier.searchOffers(SEARCH));
        supplier.lineage.markUsed("off_cheap");
        ConflictException changed = assertThrows(ConflictException.class, () -> supplier.hold(cmd(old.offerId())));
        assertEquals("FARE_CHANGED", changed.getCode());
        DuffelFlightSupplier.Refind r = supplier.refind(old.offerId());
        assertEquals(DuffelFlightSupplier.RefindKind.CHANGED, r.kind());
        assertEquals(0, r.oldTotal().compareTo(old.groupTotal()));
        assertTrue(r.newTotal().compareTo(r.oldTotal()) > 0);

        FakeDuffelTransport gone = new FakeDuffelTransport();
        DuffelFlightSupplier s2 = new DuffelFlightSupplier(new DuffelClient(gone, 8000), fx, new DuffelOfferCodec("test-secret"), holds,
                mock(SupplierLedgerClient.class), mock(com.waylo.flightseatinventoryservice.client.PackageTicketingClient.class),
                Clock.fixed(NOW, ZoneOffset.UTC), BigDecimal.ZERO, 10, 15, 120);
        gone.on("POST /air/offer_requests", 201, "offer_request.json");
        gone.on("POST /air/offer_requests", 201, "offer_request_again_gone.json");
        FlightOffer o2 = dear(s2.searchOffers(SEARCH));
        s2.lineage.markUsed("off_cheap");
        ConflictException e = assertThrows(ConflictException.class, () -> s2.hold(cmd(o2.offerId())));
        assertEquals("OFFER_EXPIRED", e.getCode());
        assertTrue(e.getMessage().contains("artık satışta değil"));
    }

    @Test
    void theDetailPageGetsItsOwnOfferRequest() {
        transport.on("POST /air/offer_requests", 201, "offer_request.json");
        transport.on("POST /air/offer_requests", 201, "offer_request_again_same.json");
        FlightOffer shared = dear(supplier.searchOffers(SEARCH));
        DuffelFlightSupplier.Refind own = supplier.ownOffer(shared.offerId());
        assertEquals(DuffelFlightSupplier.RefindKind.SAME, own.kind());
        assertNotEquals(shared.offerId(), own.offer().offerId());
        assertEquals(1, supplier.ownSearchCount());
        // a stranger books the cheap offer of the shared search: the own offer lives on
        supplier.lineage.markUsed("off_cheap");
        assertTrue(supplier.isDead(shared.offerId()));
        assertFalse(supplier.isDead(own.offer().offerId()));
    }

    @Test
    void anOfferOfUnknownOriginKeepsTheSharedOne() {
        String unknown = new DuffelOfferCodec("test-secret").encode(new DuffelOfferCodec.Token("off_unknown", new BigDecimal("100.00"), "USD",
                new BigDecimal("2.00"), USD.rate(), USD.date(), NOW.plusSeconds(300)));
        assertEquals(DuffelFlightSupplier.RefindKind.SHARED, supplier.ownOffer(unknown).kind());
        assertEquals(0, transport.count("POST /air/offer_requests"));
    }
}
