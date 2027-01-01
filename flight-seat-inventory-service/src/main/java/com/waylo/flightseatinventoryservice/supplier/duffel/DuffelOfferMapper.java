package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.supplier.AirportZones;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.Baggage;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FareCondition;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.FlightOffer;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.PassengerTypes;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.Segment;
import com.waylo.flightseatinventoryservice.supplier.fx.TcmbFxService;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

/** Duffel offer JSON -> {@link FlightOffer} (DUFFEL-ADAPTER-CONTRACT.md 2.3-2.5). Pure functions, no I/O. */
public final class DuffelOfferMapper {

    public static final String SUPPLIER = "DUFFEL";
    static final String TEST_AIRLINE_IATA = "ZZ";

    private DuffelOfferMapper() {}

    /** Test-key offer (the adapter refuses a live key unless allowed). */
    public static FlightOffer toOffer(JsonNode offer, TcmbFxService.Rate rate, BigDecimal bufferPercent,
                                      DuffelOfferCodec codec, Instant now, Duration offerTtl) {
        return toOffer(offer, rate, bufferPercent, codec, now, offerTtl, true);
    }

    /** Prices and fields of one offer at a given rate; the offer id is signed by the caller-supplied codec. */
    public static FlightOffer toOffer(JsonNode offer, TcmbFxService.Rate rate, BigDecimal bufferPercent,
                                      DuffelOfferCodec codec, Instant now, Duration offerTtl, boolean testMode) {
        BigDecimal supplierTotal = new BigDecimal(offer.path("total_amount").asString());
        String supplierCurrency = offer.path("total_currency").asString();
        BigDecimal tryTotal = TcmbFxService.toTry(supplierTotal, rate.rate(), bufferPercent);
        Instant duffelExpiry = Instant.parse(offer.path("expires_at").asString());
        Instant expires = min(duffelExpiry.minus(Duration.ofMinutes(1)), now.plus(offerTtl));

        List<Segment> segments = segments(offer);
        JsonNode owner = offer.path("owner");
        String ownerIata = text(owner, "iata_code");
        Segment first = segments.get(0);
        Segment last = segments.get(segments.size() - 1);

        String offerId = codec.encode(new DuffelOfferCodec.Token(offer.path("id").asString(), tryTotal,
                supplierCurrency, supplierTotal, rate.rate(), rate.date(), expires));
        List<String> fields = new ArrayList<>(List.of("BIRTH_DATE", "GENDER", "EMAIL", "PHONE"));
        if (offer.path("passenger_identity_documents_required").asBoolean(false)) fields.add("PASSPORT");
        // DUFFEL-PASSENGERS-BAGS-CONTRACT.md 1: groupTotal is everyone's price, totalAmount per passenger (display);
        // FLIGHT-CHILDREN-CONTRACT.md 1: a mixed party divides by everyone (not shown, the group total is)
        List<String> types = passengerTypes(offer);
        int adults = (int) types.stream().filter(PassengerTypes.ADULT::equals).count();
        int children = (int) types.stream().filter(PassengerTypes.CHILD::equals).count();
        int infants = (int) types.stream().filter(PassengerTypes.INFANT::equals).count();
        int everyone = Math.max(1, types.size());
        BigDecimal perPassenger = everyone == 1 ? tryTotal
                : tryTotal.divide(BigDecimal.valueOf(everyone), 2, java.math.RoundingMode.HALF_UP);
        adults = Math.max(1, adults);

        return new FlightOffer(offerId, SUPPLIER, first.flightNumber(), text(owner, "name"),
                first.departureAirport(), last.arrivalAirport(), first.departureTime(), last.arrivalTime(), cabin(offer),
                "TRY", perPassenger, null, expires, adults, tryTotal, segments, segments.size() - 1, durationMinutes(offer, first, last),
                ownerIata, text(owner, "logo_symbol_url"), text(owner, "conditions_of_carriage_url"),
                international(offer), baggage(offer),
                condition(offer.path("conditions").path("refund_before_departure"), supplierCurrency, rate, bufferPercent),
                condition(offer.path("conditions").path("change_before_departure"), supplierCurrency, rate, bufferPercent),
                supplierCurrency, supplierTotal, rate.rate(), rate.date(), TEST_AIRLINE_IATA.equals(ownerIata),
                List.copyOf(fields), testMode, children, infants);
    }

    /**
     * The type of every offer passenger in order, by the ages we sent (FLIGHT-CHILDREN-CONTRACT.md 7): a passenger
     * with an age is INFANT under 2, else CHILD; one without an age is ADULT. Duffel's returned type is ignored (a
     * 12-17 year old may come back as adult).
     */
    public static List<String> passengerTypes(JsonNode offer) {
        List<String> out = new ArrayList<>();
        for (JsonNode p : offer.path("passengers")) out.add(passengerType(p));
        if (out.isEmpty()) out.add(PassengerTypes.ADULT);
        return out;
    }

    static String passengerType(JsonNode p) {
        if (p.path("age").isNumber()) {
            return p.path("age").asInt() < 2 ? PassengerTypes.INFANT : PassengerTypes.CHILD;
        }
        return PassengerTypes.ADULT;
    }

    /** The age Duffel was asked for (null for adults by type). */
    public static Integer passengerAge(JsonNode p) {
        return p.path("age").isNumber() ? p.path("age").asInt() : null;
    }

    /** Local departure date of the last segment: Duffel checks ages as of the last flight's departure. */
    public static java.time.LocalDate lastDepartureDate(JsonNode offer) {
        JsonNode segs = offer.path("slices").path(offer.path("slices").size() - 1).path("segments");
        return LocalDateTime.parse(segs.path(segs.size() - 1).path("departing_at").asString()).toLocalDate();
    }

    /** Number of adult passengers of the offer (every passenger in one-type adult requests); at least 1. */
    public static int adults(JsonNode offer) {
        JsonNode p = offer.path("passengers");
        if (!p.isArray() || p.isEmpty()) return 1;
        return (int) Math.max(1, passengerTypes(offer).stream().filter(PassengerTypes.ADULT::equals).count());
    }

    /** Duffel passenger ids in the offer's order. */
    public static List<String> passengerIds(JsonNode offer) {
        List<String> ids = new ArrayList<>();
        for (JsonNode p : offer.path("passengers")) ids.add(p.path("id").asString());
        return ids;
    }

    /** The offer's cabin (first segment, first passenger) in upper case; ECONOMY when Duffel does not say. */
    public static String cabin(JsonNode offer) {
        String c = text(offer.path("slices").path(0).path("segments").path(0).path("passengers").path(0), "cabin_class");
        return c == null || c.isBlank() ? "ECONOMY" : c.trim().toUpperCase(java.util.Locale.ROOT);
    }

    /** Segments of the (single) slice with times converted from airport local time to instants. */
    public static List<Segment> segments(JsonNode offer) {
        List<Segment> out = new ArrayList<>();
        for (JsonNode s : offer.path("slices").path(0).path("segments")) {
            JsonNode marketing = s.path("marketing_carrier");
            String number = text(marketing, "iata_code") + s.path("marketing_carrier_flight_number").asString("");
            List<String> stops = new ArrayList<>();
            for (JsonNode st : s.path("stops")) {
                String code = text(st.path("airport"), "iata_code");
                if (code != null && !code.isBlank()) stops.add(code);
            }
            out.add(new Segment(number, text(marketing, "name"), text(marketing, "iata_code"),
                    text(s.path("operating_carrier"), "name"), text(s.path("origin"), "iata_code"),
                    text(s.path("destination"), "iata_code"), instant(s.path("departing_at").asString(), s.path("origin")),
                    instant(s.path("arriving_at").asString(), s.path("destination")), List.copyOf(stops),
                    zone(s.path("origin")), zone(s.path("destination"))));
        }
        if (out.isEmpty()) throw new IllegalArgumentException("Duffel offer has no segments");
        return out;
    }

    /** True when any segment touches an airport outside Türkiye. */
    public static boolean international(JsonNode offer) {
        for (JsonNode s : offer.path("slices").path(0).path("segments")) {
            if (!"TR".equals(text(s.path("origin"), "iata_country_code"))
                    || !"TR".equals(text(s.path("destination"), "iata_country_code"))) {
                return true;
            }
        }
        return false;
    }

    /** Local departure date of the first segment (the age and passport rules count on that day). */
    public static java.time.LocalDate departureDate(JsonNode offer) {
        return LocalDateTime.parse(offer.path("slices").path(0).path("segments").path(0).path("departing_at").asString())
                .toLocalDate();
    }

    static Baggage baggage(JsonNode offer) {
        JsonNode bags = offer.path("slices").path(0).path("segments").path(0).path("passengers").path(0).path("baggages");
        if (!bags.isArray()) return null;
        int carryOn = 0;
        int checked = 0;
        for (JsonNode b : bags) {
            int q = b.path("quantity").asInt(0);
            if ("carry_on".equals(b.path("type").asString())) carryOn += q;
            if ("checked".equals(b.path("type").asString())) checked += q;
        }
        return new Baggage(carryOn, checked);
    }

    static FareCondition condition(JsonNode c, String supplierCurrency, TcmbFxService.Rate rate, BigDecimal buffer) {
        if (c == null || c.isMissingNode() || c.isNull()) return null;
        Boolean allowed = c.path("allowed").isBoolean() ? c.path("allowed").asBoolean() : null;
        BigDecimal penalty = null;
        String amount = text(c, "penalty_amount");
        if (Boolean.TRUE.equals(allowed) && amount != null && supplierCurrency.equals(text(c, "penalty_currency"))) {
            penalty = TcmbFxService.toTry(new BigDecimal(amount), rate.rate(), buffer);
        }
        return new FareCondition(allowed, penalty);
    }

    private static Integer durationMinutes(JsonNode offer, Segment first, Segment last) {
        String iso = text(offer.path("slices").path(0), "duration");
        if (iso != null) {
            try {
                return (int) Duration.parse(iso).toMinutes();
            } catch (RuntimeException ignored) {
                // fall back to the segment times
            }
        }
        return (int) Duration.between(first.departureTime(), last.arrivalTime()).toMinutes();
    }

    /** The airport's zone: Duffel's time_zone (remembered), else our table; none = the offer is refused (never UTC). */
    static String zone(JsonNode airport) {
        String iata = text(airport, "iata_code");
        String tz = text(airport, "time_zone");
        if (tz != null && !tz.isBlank()) {
            AirportZones.learn(iata, tz);
            return tz;
        }
        String known = AirportZones.zoneOf(iata);
        if (known == null) throw new IllegalArgumentException("No time zone for airport " + iata);
        return known;
    }

    private static Instant instant(String local, JsonNode airport) {
        return LocalDateTime.parse(local).atZone(ZoneId.of(zone(airport))).toInstant();
    }

    static String text(JsonNode node, String field) {
        JsonNode v = node.path(field);
        return v.isMissingNode() || v.isNull() ? null : v.asString();
    }

    private static Instant min(Instant a, Instant b) { return a.isBefore(b) ? a : b; }
}
