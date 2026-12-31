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
 * FLIGHT-CHILDREN-CONTRACT.md 7 (D119) on Duffel: children are 2-17, the offer request sends a teen by age, offer
 * passengers are typed by the ages we sent (a 14-year-old Duffel returns as type adult stays our CHILD), CHILD 15 fits,
 * a Duffel ADULT of 15 is PASSENGER_AGE_UNSUPPORTED with the new text.
 */
class DuffelTeensTest {

    static final Instant NOW = Instant.parse("2026-12-20T09:00:00Z");
    static final String OFFER = "off_0000TEEN000000000001";
    static final String AD = "pas_0000TEEN0000000000AD";
    static final String TN = "pas_0000TEEN0000000000TN";
    static final TcmbFxService.Rate USD = DuffelChildrenTest.USD;
    // 14 on 22.12.2026 (the flight)
    static final LocalDate TEEN_BORN = LocalDate.of(2012, 6, 1);
    static final LocalDate DEPARTURE = LocalDate.of(2026, 12, 22);

    FakeDuffelTransport transport = new FakeDuffelTransport();
    DuffelClient client = new DuffelClient(transport, 8000);
    TcmbFxService fx = mock(TcmbFxService.class);
    DuffelOfferCodec codec = new DuffelOfferCodec("test-secret");
    SupplierHoldRepository holds = mock(SupplierHoldRepository.class);
    Map<UUID, SupplierHold> db = new HashMap<>();
    DuffelFlightSupplier supplier;

    @BeforeEach
    void setUp() {
        supplier = new DuffelFlightSupplier(client, fx, codec, holds, mock(SupplierLedgerClient.class),
                mock(PackageTicketingClient.class), Clock.fixed(NOW, ZoneOffset.UTC), BigDecimal.ZERO, 10, 15, 120);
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
        transport.on("GET /air/offers/" + OFFER, 200, "offer_teen.json");
    }

    static BigDecimal tryOf(String usd) {
        return TcmbFxService.toTry(new BigDecimal(usd), USD.rate(), BigDecimal.ZERO);
    }

    String offerId() {
        return codec.encode(new DuffelOfferCodec.Token(OFFER, tryOf("200.00"), "USD", new BigDecimal("200.00"),
                USD.rate(), USD.date(), NOW.plusSeconds(300)));
    }

    JsonNode teenOffer() {
        return DuffelClient.MAPPER.readTree(FakeDuffelTransport.fixture("offer_teen.json")).path("data");
    }

    HoldCommand cmd(String key, List<PassengerInput> passengers) {
        return new HoldCommand(offerId(), null, "Çağlar", "Öztürk", UUID.randomUUID(), key, UUID.randomUUID().toString(),
                null, null, null, "MALE", LocalDate.of(1990, 1, 2), "caglar@example.com", "+905321234567", null, null,
                null, null, passengers, null);
    }

    static PassengerInput adultBorn(LocalDate born) {
        return new PassengerInput("Kerem", "Öztürk", "MR", "MALE", born, "TR",
                "kerem@example.com", "+905321234568", null, null, null, "ADULT", null);
    }

    @Test
    void offerRequestSendsTheTeenByAge() {
        JsonNode p = DuffelClient.offerRequestBody("IST", "LHR", DEPARTURE, 1, List.of(14), "ECONOMY").path("passengers");
        assertEquals(2, p.size());
        assertEquals("adult", p.path(0).path("type").asString());
        assertEquals(14, p.path(1).path("age").asInt());
        assertTrue(p.path(1).path("type").isMissingNode());
    }

    @Test
    void teenReturnedAsAdultCountsAsChild() {
        JsonNode offer = teenOffer();
        assertEquals(List.of("ADULT", "CHILD"), DuffelOfferMapper.passengerTypes(offer));
        FlightOffer o = DuffelOfferMapper.toOffer(offer, USD, BigDecimal.ZERO, codec, NOW, java.time.Duration.ofMinutes(10));
        assertEquals(1, o.adults());
        assertEquals(1, o.children());
        assertEquals(0, o.infants());
        assertEquals(tryOf("200.00"), o.groupTotal());
        assertEquals(1, supplier.getOffer(offerId(), 1, 1, 0).children());
    }

    @Test
    void passengerTypeFollowsTheAgeNotDuffelsType() {
        JsonNode offer = DuffelClient.MAPPER.readTree("""
                {"passengers": [
                  {"id": "a", "type": "child", "age": null},
                  {"id": "b", "type": "adult", "age": 17},
                  {"id": "c", "type": "child", "age": 2},
                  {"id": "d", "type": "adult", "age": 1},
                  {"id": "e", "type": "infant_without_seat", "age": 0}
                ]}""");
        assertEquals(List.of("ADULT", "CHILD", "CHILD", "INFANT", "INFANT"), DuffelOfferMapper.passengerTypes(offer));
    }

    @Test
    void holdMapsTheTeenToItsDuffelPassengerId() {
        FlightHold h = supplier.hold(cmd("k-teen", List.of(DuffelChildrenTest.adult(), DuffelChildrenTest.child(TEEN_BORN))));
        assertEquals("HELD", h.status());
        assertEquals(2, h.passengers().size());
        assertEquals("ADULT", h.passengers().get(0).type());
        assertEquals("CHILD", h.passengers().get(1).type());
        String json = db.get(h.holdId()).getPassengersJson();
        assertTrue(json.indexOf(AD) >= 0 && json.indexOf(AD) < json.indexOf(TN));
    }

    @Test
    void teenAsAdultDoesNotMatchTheOffer() {
        // the offer was searched with a 14-year-old child: two ADULTs are not its party
        assertEquals("PASSENGER_COUNT_MISMATCH", assertThrows(BusinessRuleException.class, () -> supplier.hold(
                cmd("k-teen-adult", List.of(DuffelChildrenTest.adult(), adultBorn(TEEN_BORN))))).getRuleCode());
        assertTrue(db.isEmpty());
    }

    @Test
    void childOf15FitsDuffelAdultOf15IsUnsupported() {
        LocalDate born15 = LocalDate.of(2011, 6, 1);
        PassengerRules.requireAgeFits(born15, PassengerTypes.CHILD, DEPARTURE);
        PassengerRules.Validated lead = PassengerRules.validate(DuffelChildrenTest.adult(), null, DEPARTURE, false, 0,
                PassengerTypes.ADULT, DEPARTURE);
        assertNotNull(PassengerRules.validate(DuffelChildrenTest.child(born15), lead, DEPARTURE, false, 1,
                PassengerTypes.CHILD, DEPARTURE));
        BusinessRuleException e = assertThrows(BusinessRuleException.class, () -> PassengerRules.validate(
                adultBorn(born15), lead, DEPARTURE, false, 1, PassengerTypes.ADULT, DEPARTURE));
        assertEquals("PASSENGER_AGE_UNSUPPORTED", e.getRuleCode());
        assertEquals("Bu uçuşta 18 yaşından küçük yolcuları çocuk olarak ekleyin.", e.getMessage());
    }

    @Test
    void ageRangesPerType() {
        LocalDate d = DEPARTURE;
        assertTrue(PassengerTypes.fits(d.minusYears(17), PassengerTypes.CHILD, d));
        assertFalse(PassengerTypes.fits(d.minusYears(18), PassengerTypes.CHILD, d));
        assertTrue(PassengerTypes.fits(d.minusYears(2), PassengerTypes.CHILD, d));
        assertFalse(PassengerTypes.fits(d.minusYears(2).plusDays(1), PassengerTypes.CHILD, d));
        assertTrue(PassengerTypes.fits(d.minusYears(2).plusDays(1), PassengerTypes.INFANT, d));
        assertFalse(PassengerTypes.fits(d.minusYears(2), PassengerTypes.INFANT, d));
        assertTrue(PassengerTypes.fits(d.minusYears(12), PassengerTypes.ADULT, d));
        assertFalse(PassengerTypes.fits(d.minusYears(12).plusDays(1), PassengerTypes.ADULT, d));
        assertEquals("PASSENGER_AGE_MISMATCH", assertThrows(BusinessRuleException.class,
                () -> PassengerRules.requireAgeFits(d.minusYears(18), PassengerTypes.CHILD, d)).getRuleCode());
    }
}
