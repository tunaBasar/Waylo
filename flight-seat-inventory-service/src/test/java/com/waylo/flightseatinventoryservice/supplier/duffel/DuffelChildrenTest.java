package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.client.PackageTicketingClient;
import com.waylo.flightseatinventoryservice.client.SupplierLedgerClient;
import com.waylo.flightseatinventoryservice.domain.SupplierHold;
import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.repository.SupplierHoldRepository;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.*;
import com.waylo.flightseatinventoryservice.supplier.fx.TcmbFxService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/**
 * FLIGHT-CHILDREN-CONTRACT.md 1-3 on Duffel: offer request with ages, an offer for 1 adult + 1 child (8) + 1 infant
 * (1, infant_without_seat), type and age checks, no seat for the infant and the infant link in the order.
 */
class DuffelChildrenTest {

    static final Instant NOW = Instant.parse("2026-12-20T09:00:00Z");
    static final String OFFER = "off_0000FAMILY0000000001";
    static final String AD = "pas_0000FAMILY00000000AD";
    static final String CH = "pas_0000FAMILY00000000CH";
    static final String IN = "pas_0000FAMILY00000000IN";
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
        transport.on("GET /air/offers/" + OFFER, 200, "offer_family.json");
    }

    static BigDecimal tryOf(String usd) {
        return TcmbFxService.toTry(new BigDecimal(usd), USD.rate(), BigDecimal.ZERO);
    }

    String offerId() {
        return codec.encode(new DuffelOfferCodec.Token(OFFER, tryOf("150.00"), "USD", new BigDecimal("150.00"),
                USD.rate(), USD.date(), NOW.plusSeconds(300)));
    }

    static PassengerInput adult() {
        return new PassengerInput("Çağlar", "Öztürk", "MR", "MALE", LocalDate.of(1990, 1, 2), "TR",
                "caglar@example.com", "+905321234567", null, null, null, "ADULT", null);
    }

    static PassengerInput child(LocalDate born) {
        return new PassengerInput("Deniz", "Öztürk", null, "FEMALE", born, "TR", null, null, null, null, null,
                "CHILD", null);
    }

    static PassengerInput infant(LocalDate born, Integer infantOf) {
        return new PassengerInput("Ela", "Öztürk", null, "FEMALE", born, "TR", null, null, null, null, null,
                "INFANT", infantOf);
    }

    // 8 on 22.12.2026 (the flight) and 1 on that day
    static final LocalDate CHILD_BORN = LocalDate.of(2018, 6, 1);
    static final LocalDate INFANT_BORN = LocalDate.of(2025, 10, 1);

    List<PassengerInput> family() {
        return List.of(adult(), child(CHILD_BORN), infant(INFANT_BORN, null));
    }

    HoldCommand cmd(String key, List<PassengerInput> passengers, List<SeatChoice> seats) {
        return new HoldCommand(offerId(), null, "Çağlar", "Öztürk", UUID.randomUUID(), key, UUID.randomUUID().toString(),
                null, null, null, "MALE", LocalDate.of(1990, 1, 2), "caglar@example.com", "+905321234567", null, null,
                null, seats, passengers, null);
    }

    String lastBody(String method, String path) {
        return transport.calls.stream().filter(c -> c.method().equals(method) && c.path().startsWith(path))
                .reduce((a, b) -> b).orElseThrow().body();
    }

    // ---------- 1. search ----------

    @Test
    void offerRequestSendsAdultsByTypeThenOneAgePerChildAndInfant() {
        JsonNode body = DuffelClient.offerRequestBody("IST", "LHR", LocalDate.of(2026, 12, 22), 2, List.of(8, 4, 1),
                "ECONOMY");
        JsonNode p = body.path("passengers");
        assertEquals(5, p.size());
        assertEquals("adult", p.path(0).path("type").asString());
        assertEquals("adult", p.path(1).path("type").asString());
        int[] ages = {8, 4, 1};
        for (int i = 0; i < 3; i++) {
            assertEquals(ages[i], p.path(2 + i).path("age").asInt());
            assertTrue(p.path(2 + i).path("type").isMissingNode(), "never type and age together");
        }
        // one-type parties: exactly the D112 body
        JsonNode adults = DuffelClient.offerRequestBody("IST", "LHR", LocalDate.of(2026, 12, 22), 2, List.of(), "ECONOMY");
        assertEquals(2, adults.path("passengers").size());
    }

    @Test
    void searchPassesTheAgesToDuffel() {
        transport.on("POST /air/offer_requests", 201, "offer_request.json");
        supplier.searchOffers(new OfferSearch("IST", "LHR", LocalDate.of(2026, 12, 22), 1, null, List.of(8), List.of(1)));
        JsonNode body = DuffelClient.MAPPER.readTree(lastBody("POST", "/air/offer_requests")).path("data");
        assertEquals(3, body.path("passengers").size());
        assertEquals(8, body.path("passengers").path(1).path("age").asInt());
        assertEquals(1, body.path("passengers").path(2).path("age").asInt());
    }

    @Test
    void familyOfferCountsAdultsChildrenAndInfants() {
        JsonNode offer = DuffelClient.MAPPER.readTree(FakeDuffelTransport.fixture("offer_family.json")).path("data");
        FlightOffer o = DuffelOfferMapper.toOffer(offer, USD, BigDecimal.ZERO, codec, NOW, java.time.Duration.ofMinutes(10));
        assertEquals(1, o.adults());
        assertEquals(1, o.children());
        assertEquals(1, o.infants());
        assertEquals(tryOf("150.00"), o.groupTotal());
        assertEquals(List.of("ADULT", "CHILD", "INFANT"), DuffelOfferMapper.passengerTypes(offer));
    }

    @Test
    void getOfferChecksEveryCount() {
        assertEquals(1, supplier.getOffer(offerId(), 1, 1, 1).infants());
        assertEquals("PASSENGER_COUNT_MISMATCH",
                assertThrows(BusinessRuleException.class, () -> supplier.getOffer(offerId(), 1)).getRuleCode());
        assertEquals("PASSENGER_COUNT_MISMATCH",
                assertThrows(BusinessRuleException.class, () -> supplier.getOffer(offerId(), 1, 1, 0)).getRuleCode());
    }

    // ---------- 2. hold and ticketing ----------

    @Test
    void holdKeepsTypesAndLinksTheInfantToTheAdult() {
        FlightHold h = supplier.hold(cmd("k-family", family(), null));
        assertEquals("HELD", h.status());
        assertEquals(tryOf("150.00"), h.totalAmount());
        assertEquals(1, h.adults());
        assertEquals(3, h.passengers().size());
        assertEquals("ADULT", h.passengers().get(0).type());
        assertEquals("CHILD", h.passengers().get(1).type());
        assertEquals("INFANT", h.passengers().get(2).type());
        assertEquals(0, h.passengers().get(2).infantOf());
        String json = db.get(h.holdId()).getPassengersJson();
        assertTrue(json.contains("\"type\":\"INFANT\""));
        assertTrue(json.contains("\"infantOf\":0"));
        assertTrue(json.contains(IN));
    }

    @Test
    void ticketingNamesTheInfantOnItsAdultAndGivesEveryoneATicket() {
        FlightHold h = supplier.hold(cmd("k-ticket", family(), null));
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json")
                .on("POST /air/orders", 201, "order_instant_family.json");
        FlightHold t = supplier.issueTicket(h.holdId());
        assertEquals("CONFIRMED", t.status());
        JsonNode pax = DuffelClient.MAPPER.readTree(lastBody("POST", "/air/orders")).path("data").path("passengers");
        assertEquals(3, pax.size());
        assertEquals(AD, pax.path(0).path("id").asString());
        assertEquals(IN, pax.path(0).path("infant_passenger_id").asString());
        assertEquals(CH, pax.path(1).path("id").asString());
        assertTrue(pax.path(1).path("infant_passenger_id").isMissingNode());
        assertEquals(IN, pax.path(2).path("id").asString());
        assertTrue(pax.path(2).path("infant_passenger_id").isMissingNode());
        assertEquals("2018-06-01", pax.path(1).path("born_on").asString());
        // tickets in passenger order although Duffel listed the infant first
        assertEquals("1252328399931,1252328399932,1252328399933", t.ticketNumber());
        assertEquals("1252328399933", t.passengers().get(2).ticketNumber());
    }

    @Test
    void birthDateMustFitTheTypeAndTheSearchedAge() {
        for (List<PassengerInput> bad : List.of(
                List.of(adult(), child(LocalDate.of(2025, 1, 1)), infant(INFANT_BORN, null)), // a 1-year-old as a child
                List.of(adult(), child(CHILD_BORN), infant(LocalDate.of(2023, 1, 1), null)), // a 3-year-old as an infant
                List.of(adult(), child(LocalDate.of(2020, 1, 1)), infant(INFANT_BORN, null)))) { // 6, searched as 8
            BusinessRuleException e = assertThrows(BusinessRuleException.class,
                    () -> supplier.hold(cmd("k-age-" + bad.hashCode(), bad, null)));
            assertEquals("PASSENGER_AGE_MISMATCH", e.getRuleCode());
            assertEquals("Yolcunun yaşı seçtiğiniz yolcu türüne uymuyor.", e.getMessage());
        }
        assertTrue(db.isEmpty());
    }

    @Test
    void countsPerTypeMustBeTheOffers() {
        List<PassengerInput> twoChildren = List.of(adult(), child(CHILD_BORN), child(CHILD_BORN));
        assertEquals("PASSENGER_COUNT_MISMATCH", assertThrows(BusinessRuleException.class,
                () -> supplier.hold(cmd("k-count", twoChildren, null))).getRuleCode());
        assertEquals("PASSENGER_COUNT_MISMATCH", assertThrows(BusinessRuleException.class,
                () -> supplier.hold(cmd("k-flat", null, null))).getRuleCode());
    }

    @Test
    void infantMustSitWithAnAdult() {
        List<PassengerInput> onChild = List.of(adult(), child(CHILD_BORN), infant(INFANT_BORN, 1));
        assertEquals("INVALID_PASSENGERS", assertThrows(BusinessRuleException.class,
                () -> supplier.hold(cmd("k-lap", onChild, null))).getRuleCode());
    }

    @Test
    void noSeatForTheInfant() {
        BusinessRuleException e = assertThrows(BusinessRuleException.class,
                () -> supplier.hold(cmd("k-seat", family(), List.of(new SeatChoice(0, "2A", 2)))));
        assertEquals("SEAT_NOT_FOR_INFANT", e.getRuleCode());
        assertEquals("Kucaktaki bebek için koltuk seçilmez.", e.getMessage());
        assertEquals(0, transport.count("GET /air/seat_maps"));
    }

    @Test
    void defaultInfantOfIsTheFirstAdultWithoutAnInfant() {
        List<PassengerInput> in = new ArrayList<>(List.of(adult(), adult(), infant(INFANT_BORN, null),
                infant(INFANT_BORN, 0)));
        List<String> types = List.of("ADULT", "ADULT", "INFANT", "INFANT");
        assertEquals(java.util.Arrays.asList(null, null, 1, 0), DuffelFlightSupplier.infantOf(in, types));
    }
}
