package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.exception.ConflictException;
import com.waylo.flightseatinventoryservice.exception.ServiceUnavailableException;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.*;

/** Request building and error mapping against recorded JSON (DUFFEL-ADAPTER-CONTRACT.md 8), no network. */
class DuffelClientTest {

    FakeDuffelTransport transport = new FakeDuffelTransport();
    DuffelClient client = new DuffelClient(transport, 8000);

    static DuffelClient.Passenger passenger(String passport) {
        return new DuffelClient.Passenger("pas_1", "mr", "m", "CAGLAR", "OZTURK", LocalDate.of(1990, 1, 2),
                "caglar@example.com", "+905321234567", passport, passport == null ? null : "TR",
                passport == null ? null : LocalDate.of(2030, 1, 1));
    }

    @Test
    void searchBuildsOneWayOneAdultEconomyOneConnection() {
        transport.on("POST /air/offer_requests", 201, "offer_request.json");
        JsonNode data = client.searchOffers("IST", "LHR", LocalDate.of(2026, 12, 22));
        assertEquals(3, data.path("offers").size());
        FakeDuffelTransport.Call call = transport.calls.get(0);
        assertEquals("/air/offer_requests?return_offers=true&supplier_timeout=8000", call.path());
        JsonNode body = DuffelClient.MAPPER.readTree(call.body()).path("data");
        assertEquals("IST", body.path("slices").path(0).path("origin").asString());
        assertEquals("LHR", body.path("slices").path(0).path("destination").asString());
        assertEquals("2026-12-22", body.path("slices").path(0).path("departure_date").asString());
        assertEquals(1, body.path("passengers").size());
        assertEquals("adult", body.path("passengers").path(0).path("type").asString());
        assertEquals("economy", body.path("cabin_class").asString());
        assertEquals(1, body.path("max_connections").asInt());
    }

    @Test
    void supplierTimeoutIsClampedToDuffelLimits() {
        DuffelClient low = new DuffelClient(transport, 100);
        transport.on("POST /air/offer_requests", 201, "offer_request.json");
        low.searchOffers("IST", "LHR", LocalDate.of(2026, 12, 22));
        assertTrue(transport.calls.get(0).path().endsWith("supplier_timeout=2000"));
    }

    @Test
    void instantOrderPaysFromBalanceWithPassengerAndPassport() {
        transport.on("POST /air/orders", 201, "order_instant.json");
        JsonNode order = client.createInstantOrder("off_1", passenger("U1234567"), new BigDecimal("102.40"), "USD");
        assertEquals("RZPNX8", order.path("booking_reference").asString());
        JsonNode body = DuffelClient.MAPPER.readTree(transport.calls.get(0).body()).path("data");
        assertEquals("instant", body.path("type").asString());
        assertEquals("off_1", body.path("selected_offers").path(0).asString());
        JsonNode pax = body.path("passengers").path(0);
        assertEquals("pas_1", pax.path("id").asString());
        assertEquals("CAGLAR", pax.path("given_name").asString());
        assertEquals("1990-01-02", pax.path("born_on").asString());
        assertEquals("passport", pax.path("identity_documents").path(0).path("type").asString());
        assertEquals("U1234567", pax.path("identity_documents").path(0).path("unique_identifier").asString());
        JsonNode pay = body.path("payments").path(0);
        assertEquals("balance", pay.path("type").asString());
        assertEquals("102.40", pay.path("amount").asString());
        assertEquals("USD", pay.path("currency").asString());
    }

    @Test
    void holdOrderHasNoPaymentsAndNoPassportWhenNotRequired() {
        transport.on("POST /air/orders", 201, "order_hold.json");
        client.createHoldOrder("off_1", passenger(null));
        JsonNode body = DuffelClient.MAPPER.readTree(transport.calls.get(0).body()).path("data");
        assertEquals("hold", body.path("type").asString());
        assertTrue(body.path("payments").isMissingNode());
        assertTrue(body.path("passengers").path(0).path("identity_documents").isMissingNode());
    }

    @Test
    void paymentAndCancellationRequests() {
        transport.on("POST /air/payments", 201, "payment.json")
                .on("POST /air/order_cancellations/ore_1/actions/confirm", 200, "cancellation_confirm.json")
                .on("POST /air/order_cancellations", 201, "cancellation_quote.json");
        client.payOrder("ord_1", new BigDecimal("40.00"), "USD");
        JsonNode pay = DuffelClient.MAPPER.readTree(transport.calls.get(0).body()).path("data");
        assertEquals("ord_1", pay.path("order_id").asString());
        assertEquals("40.00", pay.path("payment").path("amount").asString());
        JsonNode quote = client.createCancellation("ord_1");
        assertEquals("77.40", quote.path("refund_amount").asString());
        client.confirmCancellation("ore_1");
        assertEquals("/air/order_cancellations/ore_1/actions/confirm", transport.calls.get(2).path());
    }

    @Test
    void findOrderByOfferEmptyList() {
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json");
        assertTrue(client.findOrderByOffer("off_1").isEmpty());
        assertEquals("/air/orders?offer_id=off_1", transport.calls.get(0).path());
    }

    @Test
    void placeQueryIsEncoded() {
        transport.on("GET /places/suggestions", 200, "places.json");
        client.placeSuggestions("New York");
        assertEquals("/places/suggestions?query=New+York", transport.calls.get(0).path());
    }

    // ---------- error mapping ----------

    private RuntimeException mapped(int status, String fixture) {
        transport.on("GET /air/offers/", status, fixture);
        DuffelApiException e = assertThrows(DuffelApiException.class, () -> client.getOffer("off_1"));
        return DuffelErrors.map(e);
    }

    @Test
    void priceChangedIsFareChanged() {
        RuntimeException e = mapped(422, "error_price_changed.json");
        assertEquals("FARE_CHANGED", assertInstanceOf(ConflictException.class, e).getCode());
    }

    @Test
    void offerGoneIsOfferExpired() {
        RuntimeException e = mapped(422, "error_offer_gone.json");
        assertEquals("OFFER_EXPIRED", assertInstanceOf(ConflictException.class, e).getCode());
    }

    @Test
    void validationIsPassengerDataInvalidWithTurkishText() {
        RuntimeException e = mapped(422, "error_validation.json");
        BusinessRuleException b = assertInstanceOf(BusinessRuleException.class, e);
        assertEquals("PASSENGER_DATA_INVALID", b.getRuleCode());
        assertFalse(b.getMessage().contains("born_on"), "Duffel's text stays in the log");
    }

    @Test
    void rateLimitAndServerErrorsAreSupplierUnavailable() {
        assertEquals("SUPPLIER_UNAVAILABLE",
                assertInstanceOf(ServiceUnavailableException.class, mapped(429, "error_429.json")).getCode());
        transport = new FakeDuffelTransport();
        client = new DuffelClient(transport, 8000);
        assertEquals("SUPPLIER_UNAVAILABLE",
                assertInstanceOf(ServiceUnavailableException.class, mapped(500, "error_500.json")).getCode());
    }

    @Test
    void timeoutIsUnknownOutcomeAndUnavailable() {
        transport.timeout("POST /air/orders");
        DuffelApiException e = assertThrows(DuffelApiException.class,
                () -> client.createInstantOrder("off_1", passenger(null), BigDecimal.TEN, "USD"));
        assertTrue(e.outcomeUnknown());
        assertEquals("SUPPLIER_UNAVAILABLE", ((ServiceUnavailableException) DuffelErrors.map(e)).getCode());
    }

    @Test
    void balanceErrorIsSupplierBalanceInsufficient() {
        RuntimeException e = DuffelErrors.map(new DuffelApiException(422, "invalid_state_error",
                "insufficient_balance", "x", null));
        assertEquals("SUPPLIER_BALANCE_INSUFFICIENT", ((BusinessRuleException) e).getRuleCode());
    }

    @Test
    void scheduleChanged() {
        RuntimeException e = DuffelErrors.map(new DuffelApiException(422, "invalid_state_error",
                "schedule_changed", "x", null));
        assertEquals("SCHEDULE_CHANGED", ((ConflictException) e).getCode());
    }

    // ---------- switch and transport ----------

    @Test
    void liveTokenWithoutAllowLiveStopsStartup() {
        IllegalStateException e = assertThrows(IllegalStateException.class,
                () -> DuffelHttpTransport.checkMode("duffel_live_secret", false));
        assertEquals("Canlı Duffel anahtarı kapalı (D94: önce kullanıcı kararı)", e.getMessage());
        assertFalse(e.getMessage().contains("secret"), "the token is never in a message");
        assertTrue(DuffelHttpTransport.checkMode("duffel_live_secret", true));
        assertFalse(DuffelHttpTransport.checkMode("duffel_test_abc", false));
    }
}
