package com.waylo.packagebookingservice.tour;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;

/**
 * Decision D127, finding a tour: the filters and the order of the public tour list, pure so a test can drive them.
 * The caller hands over every published tour whose agency has a valid TÜRSAB certificate, with its departures that are
 * on sale now (TourService.onSale: state, closing time, decision day). Filtering and paging happen after those rules, so the
 * total and the pages always fit the cards that are shown.
 */
public final class TourSearch {

    public static final int MAX_PLACES = 50;
    public enum Sort { DATE, PRICE, DURATION }

    /** All fields optional; folded texts are compared like the departure city (Turkish letters, case). */
    public record Query(String city, String to, LocalDate dateFrom, LocalDate dateTo, Integer minDays, Integer maxDays,
                        BigDecimal maxPrice, Sort sort) {
        public static Query of(String city, String to, String dateFrom, String dateTo, Integer minDays, Integer maxDays,
                               BigDecimal maxPrice, String sort) {
            LocalDate from = date("dateFrom", dateFrom);
            LocalDate until = date("dateTo", dateTo);
            if (from != null && until != null && until.isBefore(from)) throw bad("dateTo", "must not be before dateFrom");
            if (minDays != null && minDays < 1) throw bad("minDays", "must be 1 or more");
            if (maxDays != null && maxDays < 1) throw bad("maxDays", "must be 1 or more");
            if (minDays != null && maxDays != null && maxDays < minDays) throw bad("maxDays", "must not be below minDays");
            if (maxPrice != null && maxPrice.signum() < 0) throw bad("maxPrice", "must not be negative");
            Sort s;
            if (sort == null || sort.isBlank()) s = Sort.DATE;
            else {
                try { s = Sort.valueOf(sort.trim().toUpperCase(Locale.ROOT)); }
                catch (IllegalArgumentException e) { throw bad("sort", "must be date, price or duration"); }
            }
            return new Query(blankToNull(city), blankToNull(to), from, until, minDays, maxDays, maxPrice, s);
        }
    }

    /** A tour with its departures on sale now, sorted by start. */
    public record Candidate(Tour tour, List<TourDeparture> onSale) { }

    /** A tour that passes the filters: the departure the card shows and the cheapest adult price of the range. */
    public record Hit(Tour tour, TourDeparture shown, BigDecimal priceFrom) { }

    /** A suggestion for "Nereye" / "Nereden": a place or departure city with the number of tours on sale there. */
    public record Place(String name, int tours) { }

    private TourSearch() { }

    public static List<Hit> search(List<Candidate> all, Query q) {
        String city = q.city() == null ? null : TourService.fold(q.city());
        String to = q.to() == null ? null : TourService.fold(q.to());
        boolean ranged = q.dateFrom() != null || q.dateTo() != null;
        List<Hit> hits = new ArrayList<>();
        for (Candidate c : all) {
            Tour t = c.tour();
            if (city != null && !TourService.fold(t.departureCity).equals(city)) continue;
            if (to != null && !matchesTo(t, to)) continue;
            if (q.minDays() != null && t.days < q.minDays()) continue;
            if (q.maxDays() != null && t.days > q.maxDays()) continue;
            List<TourDeparture> range = c.onSale().stream()
                    .filter(d -> q.dateFrom() == null || !d.startDate.isBefore(q.dateFrom()))
                    // z4: the whole tour fits the range, its last day (start + days - 1) not after dateTo
                    .filter(d -> q.dateTo() == null || !d.startDate.plusDays(Math.max(t.days - 1, 0)).isAfter(q.dateTo()))
                    .toList();
            if (ranged && range.isEmpty()) continue;
            BigDecimal from = range.stream().map(d -> price(t, d)).filter(p -> p != null).min(Comparator.naturalOrder())
                    .orElse(range.isEmpty() ? t.priceAdult : null);
            if (q.maxPrice() != null && (range.isEmpty() || from == null || from.compareTo(q.maxPrice()) > 0)) continue;
            hits.add(new Hit(t, range.isEmpty() ? null : range.get(0), from));
        }
        hits.sort(order(q.sort()));
        return hits;
    }

    /** Places and departure cities of the tours on sale, with their tour count, most tours first, at most {@link #MAX_PLACES}. */
    public static List<Place> places(List<Candidate> all) {
        Map<String, String> names = new TreeMap<>();
        Map<String, Set<UUID>> tours = new TreeMap<>();
        for (Candidate c : all) {
            if (c.onSale().isEmpty()) continue; // only what is really on sale
            List<String> where = new ArrayList<>(TourService.list(c.tour().placesJson));
            where.add(c.tour().departureCity);
            where.addAll(regionsOf(c.tour())); // TOUR-TRUST-CONTRACT 6: "Kapadokya", "Nevşehir" for a tour in Göreme
            for (String w : where) {
                if (w == null || w.isBlank()) continue;
                String key = TourService.fold(w);
                names.putIfAbsent(key, w.trim());
                tours.computeIfAbsent(key, k -> new java.util.HashSet<>()).add(c.tour().id);
            }
        }
        return names.entrySet().stream()
                .map(e -> new Place(e.getValue(), tours.get(e.getKey()).size()))
                .sorted(Comparator.comparingInt(Place::tours).reversed().thenComparing(Place::name))
                .limit(MAX_PLACES).toList();
    }

    /**
     * TOUR-TRUST-CONTRACT 6 (D135): regions and provinces people type for places of a tour. Built in and small until worker
     * goat's shared alias table of place names reaches master; keys and members are folded.
     */
    static final Map<String, List<String>> REGIONS = Map.of(
            "Kapadokya", List.of("goreme", "urgup", "uchisar", "avanos", "derinkuyu", "kaymakli", "ortahisar", "nevsehir", "kapadokya"),
            "Nevşehir", List.of("goreme", "urgup", "uchisar", "avanos", "derinkuyu", "kaymakli", "ortahisar", "nevsehir", "kapadokya"),
            "Karadeniz", List.of("uzungol", "ayder", "trabzon", "rize", "sumela", "karadeniz"),
            "Likya", List.of("kas", "kekova", "kalkan", "fethiye", "olimpos", "likya"),
            "Ege", List.of("izmir", "efes", "sirince", "pamukkale", "bodrum", "cesme", "ege"));

    /** The regions a tour lies in, from its places and its title. */
    static List<String> regionsOf(Tour t) {
        List<String> words = new ArrayList<>();
        for (String p : TourService.list(t.placesJson)) if (p != null) words.add(TourService.fold(p));
        List<String> titleWords = t.title == null ? List.of() : List.of(TourService.fold(t.title).split("[^a-z0-9]+"));
        List<String> out = new ArrayList<>();
        // places count with every member, the title only with the region's own name ("Kapadokya turu")
        REGIONS.forEach((region, members) -> {
            if (members.stream().anyMatch(words::contains) || titleWords.contains(TourService.fold(region))) out.add(region);
        });
        out.sort(null);
        return out;
    }

    static boolean matchesTo(Tour t, String foldedTo) {
        if (TourService.fold(t.title).contains(foldedTo)) return true;
        if (regionsOf(t).stream().anyMatch(r -> TourService.fold(r).equals(foldedTo))) return true;
        return TourService.list(t.placesJson).stream().anyMatch(p -> p != null && TourService.fold(p).contains(foldedTo));
    }

    static BigDecimal price(Tour t, TourDeparture d) {
        return d.priceAdult == null ? t.priceAdult : d.priceAdult;
    }

    /** date: next shown departure, tours without one last, then newest; price: cheapest first; duration: shortest first. */
    static Comparator<Hit> order(Sort sort) {
        Comparator<Hit> byDate = Comparator.comparing((Hit h) -> h.shown() == null ? null : h.shown().startDate,
                Comparator.nullsLast(Comparator.naturalOrder()));
        Comparator<Hit> tail = Comparator.comparing((Hit h) -> h.tour().publishedAt, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(h -> h.tour().id);
        return switch (sort) {
            case PRICE -> Comparator.comparing(Hit::priceFrom, Comparator.nullsLast(Comparator.naturalOrder())).thenComparing(byDate).thenComparing(tail);
            case DURATION -> Comparator.comparingInt((Hit h) -> h.tour().days).thenComparing(byDate).thenComparing(tail);
            case DATE -> byDate.thenComparing(tail);
        };
    }

    private static LocalDate date(String field, String value) {
        if (value == null || value.isBlank()) return null;
        try { return LocalDate.parse(value.trim()); }
        catch (java.time.format.DateTimeParseException e) { throw bad(field, "must be yyyy-MM-dd"); }
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    static TourException bad(String field, String message) {
        return new TourException(400, "TOUR_QUERY_INVALID", field + ": " + message);
    }
}
