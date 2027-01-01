package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.exception.ConflictException;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FlightOffer;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.HoldCommand;
import com.waylo.flightseatinventoryservice.supplier.fx.TcmbFxService;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/** Offer token, offer mapping and passenger rules (DUFFEL-ADAPTER-CONTRACT.md 2.3, 2.5, 5, 8). */
class DuffelOfferRulesTest {

    static final Instant NOW = Instant.parse("2026-12-20T09:00:00Z");
    static final TcmbFxService.Rate USD = new TcmbFxService.Rate("USD", new BigDecimal("51.046800"), LocalDate.of(2026, 12, 8));
    DuffelOfferCodec codec = new DuffelOfferCodec("test-secret");

    static JsonNode offer(String fixture) {
        return DuffelClient.MAPPER.readTree(FakeDuffelTransport.fixture(fixture)).path("data");
    }

    // ---------- token ----------

    DuffelOfferCodec.Token token(Instant expires) {
        return new DuffelOfferCodec.Token("off_1", new BigDecimal("5227.20"), "USD", new BigDecimal("102.40"),
                USD.rate(), USD.date(), expires);
    }

    @Test
    void tokenRoundTrip() {
        String id = codec.encode(token(NOW.plusSeconds(300)));
        assertTrue(id.startsWith("DFL."));
        DuffelOfferCodec.Token t = codec.decode(id, NOW);
        assertEquals("off_1", t.duffelOfferId());
        assertEquals(0, new BigDecimal("5227.20").compareTo(t.tryTotal()));
        assertEquals("USD", t.supplierCurrency());
        assertEquals(LocalDate.of(2026, 12, 8), t.fxDate());
    }

    @Test
    void tamperedPriceIsInvalidOffer() {
        String id = codec.encode(token(NOW.plusSeconds(300)));
        String body = id.substring(4, id.indexOf('.', 4));
        String payload = new String(Base64.getUrlDecoder().decode(body)).replace("5227.20", "1.00");
        String forged = "DFL." + Base64.getUrlEncoder().withoutPadding().encodeToString(payload.getBytes())
                + id.substring(id.indexOf('.', 4));
        BusinessRuleException e = assertThrows(BusinessRuleException.class, () -> codec.decode(forged, NOW));
        assertEquals("INVALID_OFFER", e.getRuleCode());
    }

    @Test
    void otherSecretIsInvalidOffer() {
        String id = new DuffelOfferCodec("other").encode(token(NOW.plusSeconds(300)));
        assertThrows(BusinessRuleException.class, () -> codec.decode(id, NOW));
    }

    @Test
    void expiredTokenIsOfferExpired() {
        String id = codec.encode(token(NOW.minusSeconds(1)));
        assertEquals("OFFER_EXPIRED", assertThrows(ConflictException.class, () -> codec.decode(id, NOW)).getCode());
    }

    @Test
    void internalIdIsNotDuffel() {
        assertFalse(DuffelOfferCodec.isDuffel("abc.def"));
        assertTrue(DuffelOfferCodec.isDuffel("DFL.abc.def"));
    }

    // ---------- mapping ----------

    @Test
    void offerFieldsFromRecordedJson() {
        FlightOffer o = DuffelOfferMapper.toOffer(offer("offer.json"), USD, BigDecimal.ZERO, codec, NOW, Duration.ofMinutes(10));
        // 102.40 x 51.0468 = 5227.192... rounded UP to kuruş
        assertEquals(new BigDecimal("5227.20"), o.totalAmount());
        assertEquals("TRY", o.currency());
        assertNull(o.availableSeats(), "Duffel gives no seat count");
        assertTrue(o.testMode(), "a test key makes every Duffel offer a test booking");
        assertEquals("DUFFEL", o.supplier());
        assertEquals("ZZ1234", o.flightNumber());
        assertEquals("IST", o.departureAirport());
        assertEquals("LHR", o.arrivalAirport());
        assertEquals(2, o.segments().size());
        assertEquals(1, o.stops());
        assertEquals(365, o.durationMinutes());
        assertEquals(Instant.parse("2026-12-22T05:00:00Z"), o.departureTime()); // 08:00 Istanbul
        assertTrue(o.international());
        assertTrue(o.testAirline());
        assertEquals(1, o.baggage().carryOn());
        assertEquals(1, o.baggage().checked());
        assertTrue(o.refund().allowed());
        assertEquals(new BigDecimal("1276.17"), o.refund().penaltyTry()); // 25 x 51.0468 = 1276.17
        assertFalse(o.change().allowed());
        assertEquals(List.of("BIRTH_DATE", "GENDER", "EMAIL", "PHONE"), o.passengerFields());
        assertEquals("USD", o.supplierCurrency());
        assertEquals(new BigDecimal("102.40"), o.supplierTotal());
        assertEquals("https://duffel.com/conditions-of-carriage", o.conditionsOfCarriageUrl());
        // offer TTL (10 min) is shorter than Duffel's expiry - 1 min
        assertEquals(NOW.plus(Duration.ofMinutes(10)), o.expiresAt());
    }

    @Test
    void duffelExpiryMinusOneMinuteWinsWhenSooner() {
        Instant now = Instant.parse("2026-12-20T09:25:00Z");
        FlightOffer o = DuffelOfferMapper.toOffer(offer("offer.json"), USD, BigDecimal.ZERO, codec, now, Duration.ofMinutes(10));
        assertEquals(Instant.parse("2026-12-20T09:29:00Z"), o.expiresAt());
    }

    @Test
    void domesticOfferWithPassportRequirement() {
        FlightOffer o = DuffelOfferMapper.toOffer(offer("offer_hold.json"), USD, BigDecimal.ZERO, codec, NOW, Duration.ofMinutes(10));
        assertFalse(o.international());
        assertEquals(0, o.stops());
        assertTrue(o.passengerFields().contains("PASSPORT"));
        assertNull(o.refund());
        assertNull(o.baggage());
    }

    @Test
    void bufferIsAppliedBeforeRoundingUp() {
        assertEquals(new BigDecimal("102.01"), TcmbFxService.toTry(new BigDecimal("100"), BigDecimal.ONE, new BigDecimal("2.001")));
        assertEquals(new BigDecimal("0.02"), TcmbFxService.toTry(new BigDecimal("0.011"), BigDecimal.ONE, BigDecimal.ZERO));
    }

    // ---------- passenger rules ----------

    static HoldCommand cmd(String first, String last, LocalDate born, String phone, String passport, LocalDate expiry) {
        return new HoldCommand("DFL.x.y", null, first, last, UUID.randomUUID(), "k1", "o1", null, null, null,
                "FEMALE", born, "ayse@example.com", phone, passport, passport == null ? null : "tr", expiry);
    }

    static final LocalDate DEPARTURE = LocalDate.of(2026, 12, 22);

    @Test
    void transliterationToLatinCapitals() {
        assertEquals("CAGLAR OZTURK", PassengerRules.transliterate("Çağlar") + " " + PassengerRules.transliterate("Öztürk"));
        assertEquals("ISIK SIMSEK", PassengerRules.transliterate(" ışık ") + " " + PassengerRules.transliterate("Şimşek"));
        assertEquals("IPEK GUL", PassengerRules.transliterate("İpek") + " " + PassengerRules.transliterate("gül"));
    }

    @Test
    void validPassengerGetsTitleGenderAndLatinNames() {
        PassengerRules.Validated v = PassengerRules.validate(
                cmd("Ayşe", "Yılmaz", LocalDate.of(1990, 5, 1), "+90 532 123 45 67", null, null), DEPARTURE, false);
        assertEquals("AYSE", v.givenName());
        assertEquals("YILMAZ", v.familyName());
        assertEquals("ms", v.title());
        assertEquals("f", v.gender());
        assertEquals("+905321234567", v.phone());
    }

    @Test
    void underEighteenOnDepartureDayIsRejected() {
        HoldCommand c = cmd("Ali", "Kaya", DEPARTURE.minusYears(18).plusDays(1), "+905321234567", null, null);
        assertEquals("PASSENGER_AGE_UNSUPPORTED",
                assertThrows(BusinessRuleException.class, () -> PassengerRules.validate(c, DEPARTURE, false)).getRuleCode());
        HoldCommand ok = cmd("Ali", "Kaya", DEPARTURE.minusYears(18), "+905321234567", null, null);
        assertDoesNotThrow(() -> PassengerRules.validate(ok, DEPARTURE, false));
    }

    @Test
    void phoneMustBeE164() {
        HoldCommand c = cmd("Ali", "Kaya", LocalDate.of(1990, 1, 1), "05321234567", null, null);
        assertEquals("PASSENGER_DATA_INVALID",
                assertThrows(BusinessRuleException.class, () -> PassengerRules.validate(c, DEPARTURE, false)).getRuleCode());
    }

    @Test
    void passportRequiredAndValidOnDepartureDay() {
        HoldCommand missing = cmd("Ali", "Kaya", LocalDate.of(1990, 1, 1), "+905321234567", null, null);
        BusinessRuleException e = assertThrows(BusinessRuleException.class,
                () -> PassengerRules.validate(missing, DEPARTURE, true));
        assertEquals("PASSENGER_DATA_REQUIRED", e.getRuleCode());
        assertTrue(e.getMessage().contains("passportNumber"));

        HoldCommand expired = cmd("Ali", "Kaya", LocalDate.of(1990, 1, 1), "+905321234567", "U1234567", DEPARTURE.minusDays(1));
        assertEquals("PASSENGER_DATA_INVALID",
                assertThrows(BusinessRuleException.class, () -> PassengerRules.validate(expired, DEPARTURE, true)).getRuleCode());

        HoldCommand ok = cmd("Ali", "Kaya", LocalDate.of(1990, 1, 1), "+905321234567", "u1234567", DEPARTURE);
        PassengerRules.Validated v = PassengerRules.validate(ok, DEPARTURE, true);
        assertEquals("U1234567", v.passportNumber());
        assertEquals("TR", v.passportCountry());
    }

    @Test
    void missingFieldNamesTheField() {
        HoldCommand c = new HoldCommand("DFL.x.y", null, "Ali", "Kaya", UUID.randomUUID(), "k", "o", null, null, null,
                "MALE", LocalDate.of(1990, 1, 1), null, "+905321234567", null, null, null);
        BusinessRuleException e = assertThrows(BusinessRuleException.class, () -> PassengerRules.validate(c, DEPARTURE, false));
        assertEquals("PASSENGER_DATA_REQUIRED", e.getRuleCode());
        assertTrue(e.getMessage().startsWith("passengerEmail"));
    }

    @Test
    void technicalStopsOfASegmentAreKept_i2() throws Exception {
        JsonNode o = offer("offer.json").deepCopy();
        var seg = (tools.jackson.databind.node.ObjectNode) o.path("slices").path(0).path("segments").path(0);
        seg.putArray("stops").addObject().putObject("airport").put("iata_code", "IST");
        var segments = DuffelOfferMapper.segments(o);
        assertEquals(java.util.List.of("IST"), segments.get(0).technicalStops());
        assertTrue(DuffelOfferMapper.segments(offer("offer.json")).get(0).technicalStops().isEmpty());
    }
}
