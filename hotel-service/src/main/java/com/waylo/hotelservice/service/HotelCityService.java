package com.waylo.hotelservice.service;

import com.waylo.hotelservice.dto.CitySuggestion;
import com.waylo.hotelservice.dto.HotelResponse;
import com.waylo.hotelservice.util.PlaceNames;
import com.waylo.hotelservice.util.TouristTowns;
import com.waylo.hotelservice.util.TurkishProvinces;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** City typeahead built from the publicly visible hotels (the set GET /api/hotels/search can return). */
@Service
public class HotelCityService {

    public static final int MAX_QUERY_LENGTH = 50;
    public static final int DEFAULT_LIMIT = 10;
    public static final int MAX_LIMIT = 50;
    private static final int NO_MATCH = 99;

    private final HotelService hotelService;

    public HotelCityService(HotelService hotelService) {
        this.hotelService = hotelService;
    }

    public List<CitySuggestion> suggest(String q, Integer limit) {
        String key = PlaceNames.normalizeForSearch(q);
        int max = limit == null ? DEFAULT_LIMIT : Math.min(Math.max(limit, 1), MAX_LIMIT);

        Map<String, List<HotelResponse>> groups = new LinkedHashMap<>();
        for (HotelResponse hotel : hotelService.search(null, null, null)) {
            String cityKey = PlaceNames.normalizeForSearch(hotel.city());
            if (cityKey != null) {
                groups.computeIfAbsent(cityKey, k -> new ArrayList<>()).add(hotel);
            }
        }

        record Row(CitySuggestion suggestion, int rank, String sortKey) {}
        List<Row> rows = new ArrayList<>();
        for (Map.Entry<String, List<HotelResponse>> entry : groups.entrySet()) {
            int rank = key == null ? 0 : rank(entry.getKey(), key);
            if (rank == NO_MATCH) {
                continue;
            }
            List<HotelResponse> hotels = entry.getValue();
            String city = mostFrequent(hotels.stream().map(HotelResponse::city).toList());
            String country = mostFrequent(hotels.stream().map(HotelResponse::country).toList());
            int count = hotels.size() + townHotels(groups, entry.getKey()).size();
            rows.add(new Row(new CitySuggestion(city, country, count), rank, entry.getKey()));
        }

        // Extra rows: provinces that have public hotels only in their towns.
        for (String province : TurkishProvinces.NAMES) {
            String provinceKey = PlaceNames.normalizeForSearch(province);
            if (groups.containsKey(provinceKey)) {
                continue;
            }
            List<HotelResponse> townHotels = townHotels(groups, provinceKey);
            addExtra(rows, province, townHotels, provinceKey, key, (s, r) -> new Row(s, r, provinceKey));
        }
        // Extra row: the Kapadokya region.
        String regionKey = PlaceNames.normalizeForSearch(TouristTowns.REGION_NAME);
        if (!groups.containsKey(regionKey)) {
            List<HotelResponse> regionHotels = new ArrayList<>();
            for (Map.Entry<String, List<HotelResponse>> entry : groups.entrySet()) {
                if (TouristTowns.isInRegion(entry.getKey())) {
                    regionHotels.addAll(entry.getValue());
                }
            }
            addExtra(rows, TouristTowns.REGION_NAME, regionHotels, regionKey, key,
                    (s, r) -> new Row(s.withLabel(TouristTowns.REGION_NAME + " (" + TouristTowns.REGION_PROVINCE + ")"), r, regionKey));
        }
        // PERSONA-FIXES 9.6: a district people type (Kaş, Alaçatı, Side, Ölüdeniz, Uludağ) without hotels stored under
        // its own name leads to its province, shown as "Kaş (Antalya)".
        if (key != null && key.length() >= 3) {
            for (Map.Entry<String, String> town : TouristTowns.townsWithProvince().entrySet()) {
                String townKey = PlaceNames.normalizeForSearch(town.getKey());
                int r = rank(townKey, key);
                if (groups.containsKey(townKey) || r > 1) {
                    continue;
                }
                String provinceKey = PlaceNames.normalizeForSearch(town.getValue());
                List<HotelResponse> hotels = new ArrayList<>(groups.getOrDefault(provinceKey, List.of()));
                hotels.addAll(townHotels(groups, provinceKey));
                if (hotels.isEmpty()) {
                    continue;
                }
                String country = mostFrequent(hotels.stream().map(HotelResponse::country).toList());
                // PERSONA-FIXES 12.1: the row counts the district's own hotels (same rule as the web/app grouping:
                // the folded district name as a word of the address or name), 0 keeps the 9.6 fallback text.
                int own = (int) hotels.stream().filter(h -> inArea(h, townKey)).count();
                rows.add(new Row(new CitySuggestion(town.getValue(), country, own,
                        town.getKey() + " (" + town.getValue() + ")"), r, townKey));
            }
        }

        Comparator<Row> order = key == null
                ? Comparator.<Row>comparingInt(r -> -r.suggestion().hotelCount()).thenComparing(Row::sortKey)
                : Comparator.<Row>comparingInt(Row::rank).thenComparing(Row::sortKey);
        return rows.stream().sorted(order).limit(max).map(Row::suggestion).toList();
    }

    /** A hotel is in the (folded) district when the name is a whole word of its address or name (web lib/hotel-area.ts inArea). */
    static boolean inArea(HotelResponse hotel, String areaKey) {
        String text = PlaceNames.normalizeForSearch((hotel.address() == null ? "" : hotel.address()) + " "
                + (hotel.name() == null ? "" : hotel.name()));
        return text != null && java.util.regex.Pattern.compile("(^|[^a-z0-9])" + java.util.regex.Pattern.quote(areaKey) + "([^a-z0-9]|$)")
                .matcher(text).find();
    }

    /** Hotels stored under a known tourist town of the given (folded) province. */
    private static List<HotelResponse> townHotels(Map<String, List<HotelResponse>> groups, String provinceKey) {
        List<HotelResponse> result = new ArrayList<>();
        for (Map.Entry<String, List<HotelResponse>> entry : groups.entrySet()) {
            String province = TouristTowns.provinceOfTown(entry.getKey());
            if (province != null && PlaceNames.normalizeForSearch(province).equals(provinceKey)) {
                result.addAll(entry.getValue());
            }
        }
        return result;
    }

    private static <R> void addExtra(List<R> rows, String display, List<HotelResponse> hotels, String ownKey,
                                     String query, java.util.function.BiFunction<CitySuggestion, Integer, R> make) {
        if (hotels.isEmpty()) {
            return;
        }
        int rank = query == null ? 0 : rank(ownKey, query);
        if (rank == NO_MATCH) {
            return;
        }
        String country = mostFrequent(hotels.stream().map(HotelResponse::country).toList());
        rows.add(make.apply(new CitySuggestion(display, country, hotels.size()), rank));
    }

    private static int rank(String folded, String key) {
        if (folded.equals(key)) {
            return 0;
        }
        if (folded.startsWith(key)) {
            return 1;
        }
        for (String word : folded.split("[^a-z0-9]+")) {
            if (!word.isEmpty() && word.startsWith(key)) {
                return 2;
            }
        }
        return key.length() >= 3 && folded.contains(key) ? 3 : NO_MATCH;
    }

    /** Most frequent stored spelling; tie: the one with non-ASCII (Turkish) characters, then alphabetical. */
    static String mostFrequent(List<String> values) {
        Map<String, Integer> counts = new HashMap<>();
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                counts.merge(v.trim(), 1, Integer::sum);
            }
        }
        return counts.entrySet().stream()
                .sorted(Comparator.<Map.Entry<String, Integer>>comparingInt(e -> -e.getValue())
                        .thenComparing(e -> hasNonAscii(e.getKey()) ? 0 : 1)
                        .thenComparing(Map.Entry::getKey))
                .map(Map.Entry::getKey)
                .findFirst()
                .orElse(null);
    }

    private static boolean hasNonAscii(String s) {
        return s.chars().anyMatch(c -> c > 127);
    }
}
