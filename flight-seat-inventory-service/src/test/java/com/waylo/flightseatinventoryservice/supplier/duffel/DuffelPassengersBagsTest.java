package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.client.PackageTicketingClient;
import com.waylo.flightseatinventoryservice.client.SupplierLedgerClient;
import com.waylo.flightseatinventoryservice.domain.SupplierHold;
import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.exception.ConflictException;
import com.waylo.flightseatinventoryservice.repository.SupplierHoldRepository;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.*;
import com.waylo.flightseatinventoryservice.supplier.fx.TcmbFxService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.*;

/**
 * DUFFEL-PASSENGERS-BAGS-CONTRACT.md 1-3: offer request with N adults and a cabin, group and per-passenger price, extras
 * (bags), a hold with every passenger, seats per passenger and bags, ticketing with all services (one ticket per
 * passenger) and the refused-services retry.
 */
class DuffelPassengersBagsTest {

    static final Instant NOW = Instant.parse("2026-12-20T09:00:00Z");
    static final UUID ORDER = UUID.randomUUID();
    static final String OFFER = "off_0000TWOADULTS00000001";
    static final String P1 = "pas_0000TWOADULTS000000P1";
    static final String P2 = "pas_0000TWOADULTS000000P2";
    static final TcmbFxService.Rate USD = new TcmbFxService.Rate("USD", new BigDecimal("51.046800"), LocalDate.of(2026, 12, 8));

    FakeDuffelTransport transport = new FakeDuffelTransport();
    DuffelClient client = new DuffelClient(transport, 8000);
    TcmbFxService fx = mock(TcmbFxService.class);
    DuffelOfferCodec codec = new DuffelOfferCodec("test-secret");
    SupplierHoldRepository holds = mock(SupplierHoldRepository.class);
    SupplierLedgerClient ledger = mock(SupplierLedgerClient.class);
    PackageTicketingClient packageTicketing = mock(PackageTicketingClient.class);
    Map<UUID, SupplierHold> db = new HashMap<>();
    DuffelFlightSupplier supplier;

    @BeforeEach
    void setUp() {
        supplier = new DuffelFlightSupplier(client, fx, codec, holds, ledger, packageTicketing, Clock.fixed(NOW, ZoneOffset.UTC),
                BigDecimal.ZERO, 10, 15, 120);
        when(fx.rate("USD")).thenReturn(Optional.of(USD));
        when(holds.saveAndFlush(any(SupplierHold.class))).thenAnswer(i -> {
            SupplierHold h = i.getArgument(0);
            db.put(h.getId(), h);
            return h;
        });
        when(holds.findById(any())).thenAnswer(i -> Optional.ofNullable(db.get((UUID) i.getArgument(0))));
        when(holds.existsById(any())).thenAnswer(i -> db.containsKey((UUID) i.getArgument(0)));
        when(holds.findByIdempotencyKey(anyString())).thenAnswer(i -> db.values().stream()
                .filter(h -> h.getIdempotencyKey().equals(i.getArgument(0))).findFirst());
    }

    static BigDecimal tryOf(String usd) {
        return TcmbFxService.toTry(new BigDecimal(usd), USD.rate(), BigDecimal.ZERO);
    }

    String offerId() {
        return codec.encode(new DuffelOfferCodec.Token(OFFER, tryOf("204.80"), "USD", new BigDecimal("204.80"),
                USD.rate(), USD.date(), NOW.plusSeconds(300)));
    }

    static PassengerInput lead() {
        return new PassengerInput("Çağlar", "Öztürk", "MR", "MALE", LocalDate.of(1990, 1, 2), "TR",
                "caglar@example.com", "+905321234567", null, null, null);
    }

    static PassengerInput second() {
        return new PassengerInput("Ayşe", "Öztürk", "MRS", "FEMALE", LocalDate.of(1992, 3, 4), "TR",
                null, null, null, null, null);
    }

    HoldCommand cmd(String key, List<PassengerInput> passengers, List<SeatChoice> seats, List<BagChoice> bags) {
        return new HoldCommand(offerId(), null, "Çağlar", "Öztürk", UUID.randomUUID(), key, ORDER.toString(), null, null,
                null, "MALE", LocalDate.of(1990, 1, 2), "caglar@example.com", "+905321234567", null, null, null,
                seats, passengers, bags);
    }

    FlightHold holdTwo(String key) {
        transport.on("GET /air/offers/" + OFFER, 200, "offer_two_adults.json")
                .on("GET /air/seat_maps?offer_id=" + OFFER, 200, "seat_maps_two_adults.json");
        return supplier.hold(cmd(key, List.of(lead(), second()),
                List.of(new SeatChoice(0, "2A", 0), new SeatChoice(0, "2C", 1)),
                List.of(new BagChoice("ase_0000BAGP2CHECKED0000001", 1))));
    }

    String lastBody(String method, String path) {
        return transport.calls.stream().filter(c -> c.method().equals(method) && c.path().startsWith(path))
                .reduce((a, b) -> b).orElseThrow().body();
    }

    // ---------- 1. search ----------

    @Test
    void offerRequestHasOneAdultEntryPerPassengerAndTheCabinInLowerCase() {
        transport.on("POST /air/offer_requests", 201, "offer_request.json");
        client.searchOffers("IST", "LHR", LocalDate.of(2026, 12, 22), 3, "PREMIUM_ECONOMY");
        JsonNode body = DuffelClient.MAPPER.readTree(lastBody("POST", "/air/offer_requests")).path("data");
        assertEquals(3, body.path("passengers").size());
        for (JsonNode p : body.path("passengers")) assertEquals("adult", p.path("type").asString());
        assertEquals("premium_economy", body.path("cabin_class").asString());
    }

    @Test
    void twoAdultOfferHasGroupTotalPerPassengerPriceAndCabin() {
        JsonNode offer = DuffelClient.MAPPER.readTree(FakeDuffelTransport.fixture("offer_two_adults.json")).path("data");
        FlightOffer o = DuffelOfferMapper.toOffer(offer, USD, BigDecimal.ZERO, codec, NOW, java.time.Duration.ofMinutes(10));
        assertEquals(2, o.adults());
        assertEquals(tryOf("204.80"), o.groupTotal());
        assertEquals(tryOf("204.80").divide(BigDecimal.valueOf(2), 2, RoundingMode.HALF_UP), o.totalAmount());
        assertEquals("BUSINESS", o.cabin());
    }

    @Test
    void getOfferChecksTheGroupTotalAndThePassengerCount() {
        transport.on("GET /air/offers/" + OFFER, 200, "offer_two_adults.json");
        assertEquals(2, supplier.getOffer(offerId(), 2).adults());
        assertEquals("PASSENGER_COUNT_MISMATCH",
                assertThrows(BusinessRuleException.class, () -> supplier.getOffer(offerId(), 1)).getRuleCode());
    }

    // ---------- 2. extras ----------

    @Test
    void extrasListBaggageServicesOnlyInTry() {
        transport.on("GET /air/offers/" + OFFER, 200, "offer_two_adults.json");
        OfferExtras e = supplier.extras(offerId());
        assertTrue(transport.calls.get(0).path().endsWith("?return_available_services=true"));
        assertEquals("TRY", e.currency());
        assertEquals(3, e.bags().size()); // the cancel_for_any_reason service is not a bag
        ExtraBag first = e.bags().get(0);
        assertEquals(0, first.passengerIndex());
        assertEquals(List.of(0), first.segmentIndexes());
        ExtraBag p2 = e.bags().stream().filter(b -> b.passengerIndex() == 1).findFirst().orElseThrow();
        assertEquals("CHECKED", p2.kind());
        assertEquals(23, p2.maxWeightKg());
        assertEquals(2, p2.maxQuantity());
        assertEquals(tryOf("30.00"), p2.price());
        assertTrue(e.bags().stream().anyMatch(b -> "CARRY_ON".equals(b.kind()) && b.maxQuantity() == 1));
    }

    @Test
    void offerWithoutBagServicesHasNoBags() {
        JsonNode offer = DuffelClient.MAPPER.readTree(FakeDuffelTransport.fixture("offer_seats.json")).path("data");
        assertTrue(DuffelBagsMapper.toExtras(offer, USD, BigDecimal.ZERO).bags().isEmpty());
    }

    // ---------- 3. hold ----------

    @Test
    void holdKeepsEveryPassengerSeatsPerPassengerAndBags() {
        FlightHold h = holdTwo("key-two");
        assertEquals("HELD", h.status());
        assertEquals(2, h.adults());
        assertEquals("BUSINESS", h.cabin());
        BigDecimal expected = tryOf("204.80").add(tryOf("20.00")).add(tryOf("15.00")).add(tryOf("30.00"));
        assertEquals(expected, h.totalAmount());
        assertEquals(new BigDecimal("269.80"), h.supplierAmount());
        assertEquals("2A · 2C", h.seatNumber());
        assertEquals(0, h.seats().get(0).passengerIndex());
        assertEquals(1, h.seats().get(1).passengerIndex());
        assertEquals(1, h.bags().size());
        assertEquals(1, h.bags().get(0).passengerIndex());
        assertEquals(tryOf("30.00"), h.bagsAmount());
        assertEquals(2, h.passengers().size());
        assertEquals("AYSE", h.passengers().get(1).firstName());
        // services are never on a Duffel hold order: the hold stays local
        assertEquals(0, transport.count("POST /air/orders"));
        assertTrue(transport.calls.stream().anyMatch(c -> c.path().endsWith("?return_available_services=true")));
        SupplierHold stored = db.get(h.holdId());
        assertNotNull(stored.getPassengersJson());
        assertTrue(stored.getSeatServicesJson().contains("ase_0000SEAT2CP2000000001"), "seat of passenger 2 uses its own service");
        assertTrue(stored.getSeatServicesJson().contains("\"kind\":\"BAG\""));
    }

    @Test
    void twoAdultOfferNeedsThePassengersList() {
        transport.on("GET /air/offers/" + OFFER, 200, "offer_two_adults.json");
        // flat fields are one passenger: the same 422 as a list of the wrong size ("search again" on the clients)
        assertEquals("PASSENGER_COUNT_MISMATCH", assertThrows(BusinessRuleException.class,
                () -> supplier.hold(cmd("k-flat", null, null, null))).getRuleCode());
        assertEquals("PASSENGER_COUNT_MISMATCH", assertThrows(BusinessRuleException.class,
                () -> supplier.hold(cmd("k-one", List.of(lead()), null, null))).getRuleCode());
    }

    @Test
    void sameSeatTwiceOrTwoSeatsForOnePassengerAndSegmentAreRefused() {
        transport.on("GET /air/offers/" + OFFER, 200, "offer_two_adults.json")
                .on("GET /air/seat_maps?offer_id=" + OFFER, 200, "seat_maps_two_adults.json");
        assertThrows(IllegalArgumentException.class, () -> supplier.hold(cmd("k-twice", List.of(lead(), second()),
                List.of(new SeatChoice(0, "2A", 0), new SeatChoice(0, "2A", 1)), null)));
        assertThrows(IllegalArgumentException.class, () -> supplier.hold(cmd("k-double", List.of(lead(), second()),
                List.of(new SeatChoice(0, "2A", 0), new SeatChoice(0, "2C", 0)), null)));
        assertThrows(IllegalArgumentException.class, () -> supplier.hold(cmd("k-pax", List.of(lead(), second()),
                List.of(new SeatChoice(0, "2A", 2)), null)));
    }

    @Test
    void unknownBagOrTooManyIsBagUnavailable() {
        transport.on("GET /air/offers/" + OFFER, 200, "offer_two_adults.json");
        for (BagChoice b : List.of(new BagChoice("ase_UNKNOWN", 1), new BagChoice("ase_0000BAGP2CHECKED0000001", 3))) {
            ConflictException e = assertThrows(ConflictException.class,
                    () -> supplier.hold(cmd("k-" + b.id() + b.quantity(), List.of(lead(), second()), null, List.of(b))));
            assertEquals("BAG_UNAVAILABLE", e.getCode());
            assertEquals("Seçtiğiniz bagaj artık sunulmuyor. Lütfen yeniden seçin.", e.getMessage());
        }
        assertTrue(db.isEmpty());
    }

    @Test
    void twoBagsMultiplyThePiecePrice() {
        transport.on("GET /air/offers/" + OFFER, 200, "offer_two_adults.json");
        FlightHold h = supplier.hold(cmd("k-2bags", List.of(lead(), second()), null,
                List.of(new BagChoice("ase_0000BAGP1CHECKED0000001", 2))));
        assertEquals(tryOf("30.00").multiply(BigDecimal.valueOf(2)), h.bagsAmount());
        assertEquals(tryOf("30.00"), h.bags().get(0).price());
        assertEquals(new BigDecimal("264.80"), h.supplierAmount());
    }

    // ---------- 3. ticketing ----------

    @Test
    void ticketOrdersAllPassengersWithEveryServiceAndOneTicketEach() {
        FlightHold h = holdTwo("key-ticket");
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json")
                .on("POST /air/orders", 201, "order_instant_two_adults.json");
        FlightHold t = supplier.issueTicket(h.holdId());
        assertEquals("CONFIRMED", t.status());
        JsonNode body = DuffelClient.MAPPER.readTree(lastBody("POST", "/air/orders")).path("data");
        assertEquals(2, body.path("passengers").size());
        assertEquals(P1, body.path("passengers").path(0).path("id").asString());
        assertEquals(P2, body.path("passengers").path(1).path("id").asString());
        assertEquals("mrs", body.path("passengers").path(1).path("title").asString());
        // the lead's e-mail and phone go to every passenger
        assertEquals("caglar@example.com", body.path("passengers").path(1).path("email").asString());
        assertEquals("+905321234567", body.path("passengers").path(1).path("phone_number").asString());
        assertEquals(3, body.path("services").size());
        assertEquals("269.80", body.path("payments").path(0).path("amount").asString());
        // tickets in passenger order although Duffel listed passenger 2 first
        assertEquals("1252328399901,1252328399902", t.ticketNumber());
        assertEquals("1252328399901", t.passengers().get(0).ticketNumber());
        assertEquals("1252328399902", t.passengers().get(1).ticketNumber());
        assertNotEquals(Boolean.TRUE, t.seatsRefused());
        verify(ledger).payout(argThat(m -> m.amount().compareTo(new BigDecimal("269.80")) == 0));
        verify(ledger, never()).credit(any());
    }

    @Test
    void refusedServicesAreRetriedOnceWithoutAnyAndTheirShareGoesBack() {
        FlightHold h = holdTwo("key-refused");
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json")
                .on("POST /air/orders", 422, "error_seat_service.json")
                .on("POST /air/orders", 201, "order_instant_two_adults_no_services.json");
        FlightHold t = supplier.issueTicket(h.holdId());
        assertEquals("CONFIRMED", t.status());
        assertEquals(2, transport.count("POST /air/orders"));
        JsonNode retry = DuffelClient.MAPPER.readTree(lastBody("POST", "/air/orders")).path("data");
        assertTrue(retry.path("services").isMissingNode());
        assertEquals(2, retry.path("passengers").size());
        assertEquals("204.80", retry.path("payments").path(0).path("amount").asString());
        BigDecimal servicesTry = tryOf("20.00").add(tryOf("15.00")).add(tryOf("30.00"));
        assertEquals(Boolean.TRUE, t.seatsRefused());
        assertEquals(servicesTry, t.seatsRefundAmount());
        assertEquals(servicesTry, t.servicesRefundAmount());
        assertTrue(t.bags().get(0).refused());
        verify(ledger).credit(argThat(m -> m.idempotencyKey().equals("duffel-seat-credit-" + h.holdId())
                && m.amount().compareTo(new BigDecimal("65.00")) == 0));
    }

    @Test
    void orderWithoutTheBagMarksOnlyTheBagRefused() {
        FlightHold h = holdTwo("key-nobag");
        JsonNode order = DuffelClient.MAPPER.readTree(FakeDuffelTransport.fixture("order_instant_two_adults.json")).path("data");
        List<DuffelFlightSupplier.StoredSeat> services = DuffelFlightSupplier.seats(db.get(h.holdId()));
        DuffelFlightSupplier.StoredSeat bag = services.stream().filter(DuffelFlightSupplier.StoredSeat::bag).findFirst().orElseThrow();
        assertTrue(DuffelFlightSupplier.orderHasSeat(order, bag));
        JsonNode noServices = DuffelClient.MAPPER.readTree(
                FakeDuffelTransport.fixture("order_instant_two_adults_no_services.json")).path("data");
        assertFalse(DuffelFlightSupplier.orderHasSeat(noServices, bag));
    }

    @Test
    void passportsOfEveryPassengerAreDroppedAfterTicketing() {
        FlightHold h = holdTwo("key-pp");
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json")
                .on("POST /air/orders", 201, "order_instant_two_adults.json");
        supplier.issueTicket(h.holdId());
        assertFalse(db.get(h.holdId()).getPassengersJson().contains("\"passportNumber\":\""));
    }
}
