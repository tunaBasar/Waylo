package com.waylo.flightseatinventoryservice.supplier.duffel;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.math.BigDecimal;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Optional;

/**
 * Duffel API v2 calls used by the adapter (DUFFEL-ADAPTER-CONTRACT.md section 0). Bodies are wrapped in "data";
 * every method returns the unwrapped "data" node or throws {@link DuffelApiException}.
 */
@Component
@Conditional(DuffelEnabledCondition.class)
public class DuffelClient {

    static final JsonMapper MAPPER = JsonMapper.builder().build();

    /** Passenger as sent to the airline: names already in Latin capitals (DUFFEL-ADAPTER-CONTRACT.md 5). */
    public record Passenger(String id, String title, String gender, String givenName, String familyName,
                            LocalDate bornOn, String email, String phoneNumber, String passportNumber,
                            String passportCountry, LocalDate passportExpiry, String infantPassengerId) {

        public Passenger(String id, String title, String gender, String givenName, String familyName,
                         LocalDate bornOn, String email, String phoneNumber, String passportNumber,
                         String passportCountry, LocalDate passportExpiry) {
            this(id, title, gender, givenName, familyName, bornOn, email, phoneNumber, passportNumber, passportCountry,
                    passportExpiry, null);
        }
    }

    private final DuffelTransport transport;
    private final long supplierTimeoutMs;

    public DuffelClient(DuffelTransport transport,
                        @Value("${waylo.flight.duffel.supplier-timeout-ms:8000}") long supplierTimeoutMs) {
        this.transport = transport;
        this.supplierTimeoutMs = Math.max(2000, Math.min(60000, supplierTimeoutMs));
    }

    /** True with a duffel_test_ token: test bookings only. */
    public boolean testMode() { return transport.testMode(); }

    /** One-way, one adult, economy, at most one connection; returns the offer request with its offers. */
    public JsonNode searchOffers(String origin, String destination, LocalDate date) {
        return searchOffers(origin, destination, date, 1, "ECONOMY");
    }

    /**
     * One-way, {@code adults} x {type: adult}, cabin_class = the cabin in lower case (DUFFEL-PASSENGERS-BAGS-CONTRACT.md
     * 1), at most one connection.
     */
    public JsonNode searchOffers(String origin, String destination, LocalDate date, int adults, String cabin) {
        return searchOffers(origin, destination, date, adults, java.util.List.of(), cabin);
    }

    /**
     * FLIGHT-CHILDREN-CONTRACT.md 1: {@code adults} x {type: adult}, then one {age: n} per child and per infant in that
     * order (Duffel: under 18 give the age, never type and age together; an infant comes back as infant_without_seat).
     */
    public JsonNode searchOffers(String origin, String destination, LocalDate date, int adults,
                                 java.util.List<Integer> agesUnder18, String cabin) {
        return call("POST", "/air/offer_requests?return_offers=true&supplier_timeout=" + supplierTimeoutMs,
                offerRequestBody(origin, destination, date, adults, agesUnder18, cabin));
    }

    static ObjectNode offerRequestBody(String origin, String destination, LocalDate date, int adults,
                                       java.util.List<Integer> agesUnder18, String cabin) {
        ObjectNode data = MAPPER.createObjectNode();
        ObjectNode slice = data.putArray("slices").addObject();
        slice.put("origin", origin);
        slice.put("destination", destination);
        slice.put("departure_date", date.toString());
        ArrayNode passengers = data.putArray("passengers");
        for (int i = 0; i < Math.max(1, adults); i++) {
            passengers.addObject().put("type", "adult");
        }
        if (agesUnder18 != null) {
            for (Integer age : agesUnder18) passengers.addObject().put("age", age);
        }
        data.put("cabin_class", (cabin == null ? "ECONOMY" : cabin).toLowerCase(java.util.Locale.ROOT));
        data.put("max_connections", 1);
        return data;
    }

    public JsonNode getOffer(String offerId) {
        return call("GET", "/air/offers/" + enc(offerId), null);
    }

    /** The offer with its available services (bags) (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 2). */
    public JsonNode getOfferWithServices(String offerId) {
        return call("GET", "/air/offers/" + enc(offerId) + "?return_available_services=true", null);
    }

    /** One seat map per segment (SEAT-MAP-CONTRACT.md 6.1); empty array when the airline gives none. */
    public JsonNode getSeatMaps(String offerId) {
        return call("GET", "/air/seat_maps?offer_id=" + enc(offerId), null);
    }

    /** Instant order paid from the Duffel balance. */
    public JsonNode createInstantOrder(String offerId, Passenger p, BigDecimal amount, String currency) {
        return createInstantOrder(offerId, p, amount, currency, java.util.List.of());
    }

    /** A service on an instant order with its quantity (seat 1, bags 1..max). */
    public record ServiceQuantity(String id, int quantity) {}

    /**
     * Instant order with every passenger and services (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3): the amount is the offer
     * total plus the services. Hold orders never carry services.
     */
    public JsonNode createInstantOrder(String offerId, java.util.List<Passenger> passengers, BigDecimal amount,
                                       String currency, java.util.List<ServiceQuantity> services) {
        ObjectNode data = orderBody("instant", offerId, passengers);
        if (services != null && !services.isEmpty()) {
            ArrayNode arr = data.putArray("services");
            for (ServiceQuantity s : services) {
                arr.addObject().put("id", s.id()).put("quantity", s.quantity());
            }
        }
        ObjectNode payment = data.putArray("payments").addObject();
        payment.put("type", "balance");
        payment.put("currency", currency);
        payment.put("amount", amount.toPlainString());
        return call("POST", "/air/orders", data);
    }

    /** Hold order with every passenger (no services). */
    public JsonNode createHoldOrder(String offerId, java.util.List<Passenger> passengers) {
        return call("POST", "/air/orders", orderBody("hold", offerId, passengers));
    }

    /**
     * Instant order with seat services (SEAT-MAP-CONTRACT.md 6.3): services [{id, quantity: 1}], the amount is the offer
     * total plus the services' total_amount. Hold orders never carry services (Duffel omits them on type hold).
     */
    public JsonNode createInstantOrder(String offerId, Passenger p, BigDecimal amount, String currency,
                                       java.util.List<String> serviceIds) {
        ObjectNode data = orderBody("instant", offerId, p);
        if (serviceIds != null && !serviceIds.isEmpty()) {
            ArrayNode services = data.putArray("services");
            for (String id : serviceIds) {
                services.addObject().put("id", id).put("quantity", 1);
            }
        }
        ObjectNode payment = data.putArray("payments").addObject();
        payment.put("type", "balance");
        payment.put("currency", currency);
        payment.put("amount", amount.toPlainString());
        return call("POST", "/air/orders", data);
    }

    /** Hold order without payment (only when the offer does not require instant payment). */
    public JsonNode createHoldOrder(String offerId, Passenger p) {
        return call("POST", "/air/orders", orderBody("hold", offerId, p));
    }

    public JsonNode getOrder(String orderId) {
        return call("GET", "/air/orders/" + enc(orderId), null);
    }

    /** The order made from an offer, if any (Duffel has no idempotency key). */
    public Optional<JsonNode> findOrderByOffer(String offerId) {
        JsonNode list = call("GET", "/air/orders?offer_id=" + enc(offerId), null);
        return list != null && list.isArray() && !list.isEmpty() ? Optional.of(list.get(0)) : Optional.empty();
    }

    /** Pays a hold order from the balance. */
    public JsonNode payOrder(String orderId, BigDecimal amount, String currency) {
        ObjectNode data = MAPPER.createObjectNode();
        data.put("order_id", orderId);
        ObjectNode payment = data.putObject("payment");
        payment.put("type", "balance");
        payment.put("amount", amount.toPlainString());
        payment.put("currency", currency);
        return call("POST", "/air/payments", data);
    }

    public JsonNode createCancellation(String orderId) {
        ObjectNode data = MAPPER.createObjectNode();
        data.put("order_id", orderId);
        return call("POST", "/air/order_cancellations", data);
    }

    public JsonNode confirmCancellation(String cancellationId) {
        return call("POST", "/air/order_cancellations/" + enc(cancellationId) + "/actions/confirm", null);
    }

    public JsonNode placeSuggestions(String query) {
        return call("GET", "/places/suggestions?query=" + enc(query), null);
    }

    static ObjectNode orderBody(String type, String offerId, Passenger p) {
        return orderBody(type, offerId, java.util.List.of(p));
    }

    static ObjectNode orderBody(String type, String offerId, java.util.List<Passenger> passengers) {
        ObjectNode data = MAPPER.createObjectNode();
        data.put("type", type);
        data.putArray("selected_offers").add(offerId);
        ArrayNode paxList = data.putArray("passengers");
        for (Passenger p : passengers) {
        ObjectNode pax = paxList.addObject();
        pax.put("id", p.id());
        pax.put("title", p.title());
        pax.put("gender", p.gender());
        pax.put("given_name", p.givenName());
        pax.put("family_name", p.familyName());
        pax.put("born_on", p.bornOn().toString());
        pax.put("email", p.email());
        pax.put("phone_number", p.phoneNumber());
        if (p.infantPassengerId() != null) pax.put("infant_passenger_id", p.infantPassengerId());
        if (p.passportNumber() != null) {
            ArrayNode docs = pax.putArray("identity_documents");
            ObjectNode doc = docs.addObject();
            doc.put("type", "passport");
            doc.put("unique_identifier", p.passportNumber());
            doc.put("issuing_country_code", p.passportCountry());
            doc.put("expires_on", p.passportExpiry().toString());
        }
        }
        return data;
    }

    private JsonNode call(String method, String path, ObjectNode data) {
        String body = null;
        if (data != null) {
            ObjectNode wrapper = MAPPER.createObjectNode();
            wrapper.set("data", data);
            body = MAPPER.writeValueAsString(wrapper);
        } else if ("POST".equals(method)) {
            body = "{}";
        }
        DuffelTransport.Response r = transport.send(method, path, body);
        if (r.status() >= 200 && r.status() < 300) {
            return parse(r.body()).path("data");
        }
        throw error(r.status(), r.body());
    }

    /** Maps Duffel's {"errors":[{type, title, message, code}]} to an exception carrying the first error. */
    static DuffelApiException error(int status, String body) {
        JsonNode first = parse(body).path("errors").path(0);
        String type = first.path("type").asString("");
        String code = first.path("code").asString("");
        String message = first.path("message").asString(first.path("title").asString("HTTP " + status));
        JsonNode source = first.path("source");
        String pointer = source.path("pointer").asString("");
        if (pointer.isEmpty()) pointer = source.path("field").asString("");
        return new DuffelApiException(status, type, code, message, null, pointer.isEmpty() ? null : pointer);
    }

    private static JsonNode parse(String body) {
        if (body == null || body.isBlank()) return MAPPER.createObjectNode();
        try {
            return MAPPER.readTree(body);
        } catch (JacksonException e) {
            return MAPPER.createObjectNode();
        }
    }

    private static String enc(String v) {
        return URLEncoder.encode(v, StandardCharsets.UTF_8);
    }
}
