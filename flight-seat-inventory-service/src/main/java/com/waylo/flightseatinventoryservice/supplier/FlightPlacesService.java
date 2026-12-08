package com.waylo.flightseatinventoryservice.supplier;

import com.waylo.flightseatinventoryservice.client.AirportClient;
import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.exception.BadRequestException;
import com.waylo.flightseatinventoryservice.supplier.duffel.DuffelApiException;
import com.waylo.flightseatinventoryservice.supplier.duffel.DuffelClient;
import feign.FeignException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * GET /api/flight-places (DUFFEL-ADAPTER-CONTRACT.md 2.6): our Turkish airports first, then Duffel airports and
 * cities when the adapter is active (Duffel answers cached for a day).
 */
@Service
public class FlightPlacesService {

    private static final Logger log = LoggerFactory.getLogger(FlightPlacesService.class);
    static final Duration DUFFEL_CACHE = Duration.ofDays(1);
    static final int LIMIT = 20;

    public record Place(String iataCode, String name, String cityName, String countryCode, String type) {}

    private record Cached(Instant at, List<Place> places) {}

    private final AirportClient airports;
    private final Optional<DuffelClient> duffel;
    private final Clock clock;
    private final Map<String, Cached> cache = new ConcurrentHashMap<>();

    public FlightPlacesService(AirportClient airports, ObjectProvider<DuffelClient> duffel, Clock clock) {
        this.airports = airports;
        this.duffel = Optional.ofNullable(duffel.getIfAvailable());
        this.clock = clock;
    }

    public List<Place> search(String rawQuery) {
        String q = rawQuery == null ? "" : rawQuery.trim();
        if (q.length() < 2) {
            throw new BadRequestException("INVALID_PLACE_QUERY", "q must have at least 2 characters");
        }
        Map<String, Place> byCode = new LinkedHashMap<>();
        for (Place p : ours(q)) byCode.putIfAbsent(p.type() + ":" + p.iataCode(), p);
        for (Place p : duffelPlaces(q)) byCode.putIfAbsent(p.type() + ":" + p.iataCode(), p);
        List<Place> out = new ArrayList<>(byCode.values());
        return out.size() > LIMIT ? List.copyOf(out.subList(0, LIMIT)) : out;
    }

    private List<Place> ours(String q) {
        try {
            ApiResponse<List<AirportClient.AirportDetail>> r = airports.search(q, LIMIT);
            if (r == null || r.data() == null) return List.of();
            return r.data().stream()
                    .map(a -> new Place(a.iataCode(), a.name(), a.city(), "TR", "airport"))
                    .toList();
        } catch (FeignException e) {
            log.warn("Airport search failed: HTTP {}", e.status());
            return List.of();
        }
    }

    private List<Place> duffelPlaces(String q) {
        if (duffel.isEmpty()) return List.of();
        String key = q.toLowerCase(Locale.ROOT);
        Instant now = clock.instant();
        Cached hit = cache.get(key);
        if (hit != null && hit.at().plus(DUFFEL_CACHE).isAfter(now)) return hit.places();
        try {
            List<Place> places = parse(duffel.get().placeSuggestions(q));
            cache.put(key, new Cached(now, places));
            return places;
        } catch (DuffelApiException e) {
            log.warn("Duffel place suggestions failed: HTTP {}", e.status());
            return List.of();
        }
    }

    /** Duffel places/suggestions data -> airports and cities with an IATA code. */
    static List<Place> parse(JsonNode data) {
        List<Place> out = new ArrayList<>();
        for (JsonNode p : data) {
            String type = p.path("type").asString("");
            String code = p.path("iata_code").asString("");
            if (code.isEmpty() || !(type.equals("airport") || type.equals("city"))) continue;
            String city = p.path("city_name").isString() ? p.path("city_name").asString()
                    : type.equals("city") ? p.path("name").asString() : null;
            out.add(new Place(code, p.path("name").asString(), city, p.path("iata_country_code").asString(null), type));
        }
        return out;
    }
}
