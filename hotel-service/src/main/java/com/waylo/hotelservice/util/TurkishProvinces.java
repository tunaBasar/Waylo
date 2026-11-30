package com.waylo.hotelservice.util;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** The 81 Turkish provinces in their Turkish spelling, used to store province names canonically. */
public final class TurkishProvinces {

    public static final List<String> NAMES = List.of(
            "Adana", "Adıyaman", "Afyonkarahisar", "Ağrı", "Aksaray", "Amasya", "Ankara", "Antalya", "Ardahan",
            "Artvin", "Aydın", "Balıkesir", "Bartın", "Batman", "Bayburt", "Bilecik", "Bingöl", "Bitlis", "Bolu",
            "Burdur", "Bursa", "Çanakkale", "Çankırı", "Çorum", "Denizli", "Diyarbakır", "Düzce", "Edirne", "Elazığ",
            "Erzincan", "Erzurum", "Eskişehir", "Gaziantep", "Giresun", "Gümüşhane", "Hakkari", "Hatay", "Iğdır",
            "Isparta", "İstanbul", "İzmir", "Kahramanmaraş", "Karabük", "Karaman", "Kars", "Kastamonu", "Kayseri",
            "Kilis", "Kırıkkale", "Kırklareli", "Kırşehir", "Kocaeli", "Konya", "Kütahya", "Malatya", "Manisa",
            "Mardin", "Mersin", "Muğla", "Muş", "Nevşehir", "Niğde", "Ordu", "Osmaniye", "Rize", "Sakarya", "Samsun",
            "Şanlıurfa", "Siirt", "Sinop", "Şırnak", "Sivas", "Tekirdağ", "Tokat", "Trabzon", "Tunceli", "Uşak", "Van",
            "Yalova", "Yozgat", "Zonguldak");

    private static final Map<String, String> BY_FOLDED = new LinkedHashMap<>();

    static {
        for (String name : NAMES) {
            BY_FOLDED.put(PlaceNames.normalizeForSearch(name), name);
        }
    }

    private TurkishProvinces() {
    }

    /**
     * Returns the Turkish spelling when the (folded) input is a province name ("Istanbul" gives "İstanbul"),
     * otherwise the trimmed input unchanged (districts and foreign cities stay as typed). Null or blank is returned as is.
     */
    public static String canonical(String city) {
        if (city == null || city.isBlank()) {
            return city;
        }
        String province = BY_FOLDED.get(PlaceNames.normalizeForSearch(city));
        return province != null ? province : city.trim();
    }
}
