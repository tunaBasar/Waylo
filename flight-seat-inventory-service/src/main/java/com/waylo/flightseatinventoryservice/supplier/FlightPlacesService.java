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

    /** reason: why an alias answer stands first ("Kapadokya için en yakın: Nevşehir, Kayseri"), null otherwise. */
    public record Place(String iataCode, String name, String cityName, String countryCode, String type, String reason) {
        public Place(String iataCode, String name, String cityName, String countryCode, String type) {
            this(iataCode, name, cityName, countryCode, type, null);
        }
    }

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
        return search(rawQuery, null);
    }

    /**
     * SEARCH-DISCOVERY-CONTRACT.md 19: alias answers first (names people know, with the reason), then our airports, then
     * Duffel. When an alias matched, Duffel rows that do not contain the query (fuzzy guesses like "Larsen Bay" for "Köln")
     * are dropped. Known airports are named in the reader's language (lang "en" English, otherwise Turkish).
     */
    public List<Place> search(String rawQuery, String lang) {
        boolean en = lang != null && lang.trim().toLowerCase(Locale.ROOT).startsWith("en");
        String q = rawQuery == null ? "" : rawQuery.trim();
        if (q.length() < 2) {
            throw new BadRequestException("INVALID_PLACE_QUERY", "q must have at least 2 characters");
        }
        Map<String, Place> byCode = new LinkedHashMap<>();
        List<PlaceAliases.Alias> aliases = PlaceAliases.find(q);
        for (PlaceAliases.Alias al : aliases) {
            String reason = PlaceAliases.reason(al, en);
            for (String iata : al.iatas()) {
                PlaceAliases.Airport ap = PlaceAliases.airport(iata);
                if (ap != null) byCode.putIfAbsent("airport:" + iata, new Place(iata, ap.name(en), ap.city(en), ap.country(), "airport", reason));
            }
        }
        List<Place> own = ours(q);
        for (Place p : own) byCode.putIfAbsent(p.type() + ":" + p.iataCode(), named(p, en));
        String fq = PlaceAliases.fold(q);
        for (Place p : turkishCityNames(duffelPlaces(q), own, this::ours)) {
            if (!aliases.isEmpty() && !mentions(p, fq)) continue;
            byCode.putIfAbsent(p.type() + ":" + p.iataCode(), named(p, en));
        }
        List<Place> out = new ArrayList<>(byCode.values());
        return out.size() > LIMIT ? List.copyOf(out.subList(0, LIMIT)) : out;
    }

    /** A Duffel or own row in the reader's language when the alias table knows the airport. */
    static Place named(Place p, boolean en) {
        PlaceAliases.Airport ap = "airport".equals(p.type()) ? PlaceAliases.airport(p.iataCode()) : null;
        if (ap != null) return new Place(p.iataCode(), ap.name(en), ap.city(en), p.countryCode(), p.type(), p.reason());
        if (!en && "city".equals(p.type())) {
            for (PlaceAliases.Airport a : PlaceAliases.AIRPORTS.values()) {
                if (PlaceAliases.fold(a.cityEn()).equals(PlaceAliases.fold(p.name()))) {
                    return new Place(p.iataCode(), a.cityTr(), a.cityTr(), p.countryCode(), p.type(), p.reason());
                }
            }
        }
        return p;
    }

    private static boolean mentions(Place p, String foldedQuery) {
        return PlaceAliases.fold(p.name()).contains(foldedQuery) || PlaceAliases.fold(p.cityName()).contains(foldedQuery)
                || PlaceAliases.fold(p.iataCode()).equals(foldedQuery);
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

    /**
     * Duffel names Turkish cities in English ("Istanbul", "Izmir"): a city with country TR takes the Turkish name of our own
     * airport list (name and cityName), matched without Turkish letters and case. When the airports found for the query do not
     * name that city (a search typed "Izmir"), our list is asked once more with Duffel's city name. Unknown cities and
     * foreign ones stay as they come.
     */
    static List<Place> turkishCityNames(List<Place> duffelPlaces, List<Place> own, java.util.function.Function<String, List<Place>> lookup) {
        Map<String, String> turkish = new LinkedHashMap<>();
        java.util.function.Consumer<List<Place>> learn = list -> {
            for (Place p : list) {
                if (p.cityName() != null && !p.cityName().isBlank()) turkish.putIfAbsent(fold(p.cityName()), p.cityName());
            }
        };
        learn.accept(own);
        List<Place> out = new ArrayList<>(duffelPlaces.size());
        for (Place p : duffelPlaces) {
            if (!"city".equals(p.type()) || !"TR".equals(p.countryCode()) || p.name() == null) {
                out.add(p);
                continue;
            }
            if (!turkish.containsKey(fold(p.name())) && p.name().trim().length() >= 2) learn.accept(lookup.apply(p.name().trim()));
            String tr = turkish.get(fold(p.name()));
            out.add(tr == null ? p : new Place(p.iataCode(), tr, tr, p.countryCode(), p.type()));
        }
        return out;
    }

    /** "İstanbul", "Istanbul", "ISTANBUL" and "istanbul" fold to the same key (marks removed, dotless i as i). */
    static String fold(String s) {
        if (s == null) return "";
        String n = java.text.Normalizer.normalize(s.trim(), java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return n.replace('ı', 'i').replace('İ', 'I').toLowerCase(Locale.ROOT);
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
