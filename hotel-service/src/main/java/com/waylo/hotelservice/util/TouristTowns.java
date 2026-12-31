package com.waylo.hotelservice.util;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Well-known tourist towns and the province they belong to, plus the Kapadokya region alias.
 * Matching is one way: a province or region query finds its towns, a town query never finds the province.
 */
public final class TouristTowns {

    /** Display name of the region (also the value the typeahead sends back as city). */
    public static final String REGION_NAME = "Kapadokya";
    public static final String REGION_PROVINCE = "Nevşehir";

    private static final Map<String, String> TOWN_TO_PROVINCE = new HashMap<>();
    /** Display spelling of each town, in the order added (PERSONA-FIXES 9.6 typeahead rows). */
    private static final Map<String, String> TOWN_DISPLAY = new java.util.LinkedHashMap<>();
    private static final Map<String, List<String>> TOWN_TO_AIRPORTS = new HashMap<>();
    private static final Set<String> PROVINCE_KEYS = new HashSet<>();
    private static final Set<String> REGION_ALIASES = Set.of("kapadokya", "cappadocia");

    static {
        add("Muğla", "Bodrum", "Marmaris", "Fethiye", "Ölüdeniz", "Göcek", "Dalyan", "Datça", "Dalaman",
                "Köyceğiz", "Ortaca", "Milas");
        add("Antalya", "Alanya", "Manavgat", "Side", "Kaş", "Kalkan", "Belek", "Serik", "Konyaaltı", "Lara",
                "Olympos", "Çıralı", "Finike", "Demre");
        add("Nevşehir", "Göreme", "Ürgüp", "Uçhisar", "Avanos", "Ortahisar", "Mustafapaşa");
        add("İzmir", "Çeşme", "Alaçatı", "Urla", "Seferihisar", "Foça", "Dikili", "Selçuk", "Şirince");
        add("Aydın", "Kuşadası", "Didim");
        add("Balıkesir", "Ayvalık", "Cunda");
        add("Çanakkale", "Bozcaada", "Gökçeada", "Assos");
        add("Trabzon", "Uzungöl");
        add("Denizli", "Pamukkale");
        add("Sakarya", "Sapanca");
        add("Bolu", "Abant");
        add("Bartın", "Amasra");
        add("Rize", "Ayder");
        add("Bursa", "Uludağ");
        airports("Kuşadası", "ADB", "BJV");
        airports("Didim", "BJV", "ADB");
        airports("Kaş", "DLM", "AYT");
        airports("Kalkan", "DLM", "AYT");
        for (String town : new String[]{"Göreme", "Ürgüp", "Uçhisar", "Avanos", "Ortahisar", "Mustafapaşa"}) {
            airports(town, "NAV", "ASR");
        }
        airports("Amasra", "ONQ");
        airports("Sapanca", "SAW", "KCO");
        for (String p : TurkishProvinces.NAMES) {
            PROVINCE_KEYS.add(PlaceNames.normalizeForSearch(p));
        }
    }

    private TouristTowns() {
    }

    private static void add(String province, String... towns) {
        for (String town : towns) {
            TOWN_TO_PROVINCE.put(PlaceNames.normalizeForSearch(town), province);
            TOWN_DISPLAY.put(town, province);
        }
    }

    private static void airports(String town, String... codes) {
        TOWN_TO_AIRPORTS.put(PlaceNames.normalizeForSearch(town), List.of(codes));
    }

    /** Every known town (display spelling) with its province, in a stable order. */
    public static Map<String, String> townsWithProvince() {
        return java.util.Collections.unmodifiableMap(TOWN_DISPLAY);
    }

    /** Ordered IATA codes (first = usual choice) of the airports used for a town, empty when none. */
    public static List<String> airportsOfTown(String town) {
        String key = PlaceNames.normalizeForSearch(town);
        List<String> codes = key == null ? null : TOWN_TO_AIRPORTS.get(key);
        return codes == null ? List.of() : codes;
    }

    /** Province (Turkish spelling) of a known tourist town, or null (also null for blank or unknown). */
    public static String provinceOfTown(String town) {
        String key = PlaceNames.normalizeForSearch(town);
        return key == null ? null : TOWN_TO_PROVINCE.get(key);
    }

    /** True when the folded text is Kapadokya or Cappadocia. */
    public static boolean isRegionAlias(String value) {
        String key = PlaceNames.normalizeForSearch(value);
        return key != null && REGION_ALIASES.contains(key);
    }

    /** True when the text is one of the 81 provinces (folded). */
    public static boolean isProvince(String value) {
        String key = PlaceNames.normalizeForSearch(value);
        return key != null && PROVINCE_KEYS.contains(key);
    }

    /** True when the stored city belongs to the region: Nevşehir itself or one of its towns. */
    public static boolean isInRegion(String storedCity) {
        String key = PlaceNames.normalizeForSearch(storedCity);
        if (key == null) {
            return false;
        }
        return key.equals(PlaceNames.normalizeForSearch(REGION_PROVINCE)) || REGION_PROVINCE.equals(TOWN_TO_PROVINCE.get(key));
    }

    /** Display names of the region: Kapadokya and Cappadocia. */
    public static List<String> regionDisplayNames() {
        return new ArrayList<>(List.of(REGION_NAME, "Cappadocia"));
    }

    /**
     * True when the query is blank, equals the stored city (folded), is a province and the stored city is
     * that province or one of its towns, or is the region alias and the stored city is in the region.
     */
    public static boolean matchesArea(String storedCity, String query) {
        String q = PlaceNames.normalizeForSearch(query);
        if (q == null) {
            return true;
        }
        String stored = PlaceNames.normalizeForSearch(storedCity);
        if (stored == null) {
            return false;
        }
        if (stored.equals(q)) {
            return true;
        }
        if (PROVINCE_KEYS.contains(q)) {
            String province = TOWN_TO_PROVINCE.get(stored);
            return province != null && PlaceNames.normalizeForSearch(province).equals(q);
        }
        if (REGION_ALIASES.contains(q)) {
            return isInRegion(storedCity);
        }
        return false;
    }
}
