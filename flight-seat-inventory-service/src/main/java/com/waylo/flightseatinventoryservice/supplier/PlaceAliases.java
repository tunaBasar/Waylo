package com.waylo.flightseatinventoryservice.supplier;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * SEARCH-DISCOVERY-CONTRACT.md 19 (names people know): the one alias table of Waylo, Turkish and English (and local)
 * names of regions, resorts and cities mapped to their airports and cities. Used by GET /api/flight-places (aliases first,
 * then our airports, then Duffel) and by GET /api/place-aliases for the bus, hotel and planner boxes.
 */
public final class PlaceAliases {

    /** One airport with its names in Turkish and English; country ISO code ("TR", "DE"), city code when Duffel knows one. */
    public record Airport(String iata, String nameTr, String nameEn, String cityTr, String cityEn, String country) {
        public String name(boolean en) { return en ? nameEn : nameTr; }
        public String city(boolean en) { return en ? cityEn : cityTr; }
    }

    /** A name people type ("Kapadokya", "Köln") and what it means; region = a place without its own airport. */
    public record Alias(String labelTr, String labelEn, List<String> iatas, boolean region) {}

    /** What GET /api/place-aliases answers: the alias, its cities (Turkish names, the bus and hotel boxes' values), airports. */
    public record Hit(String alias, List<String> cities, List<String> airports, String reason) {}

    static final Map<String, Airport> AIRPORTS = new LinkedHashMap<>();
    static final Map<String, Alias> ALIASES = new LinkedHashMap<>();

    private static void a(String iata, String nameTr, String nameEn, String cityTr, String cityEn, String country) {
        AIRPORTS.put(iata, new Airport(iata, nameTr, nameEn, cityTr, cityEn, country));
    }

    /** keys: every spelling people type; the first Turkish one is the label, the English one the English label. */
    private static void region(String labelTr, String labelEn, List<String> keys, String... iatas) {
        Alias al = new Alias(labelTr, labelEn, List.of(iatas), true);
        for (String k : keys) ALIASES.put(fold(k), al);
    }

    private static void city(String labelTr, String labelEn, List<String> keys, String... iatas) {
        Alias al = new Alias(labelTr, labelEn, List.of(iatas), false);
        for (String k : keys) ALIASES.put(fold(k), al);
    }

    static {
        // Turkish airports (English names for the English mode)
        a("IST", "İstanbul Havalimanı", "Istanbul Airport", "İstanbul", "Istanbul", "TR");
        a("SAW", "Sabiha Gökçen Havalimanı", "Sabiha Gokcen Airport", "İstanbul", "Istanbul", "TR");
        a("ESB", "Ankara Esenboğa Havalimanı", "Ankara Esenboga Airport", "Ankara", "Ankara", "TR");
        a("ADB", "İzmir Adnan Menderes Havalimanı", "Izmir Adnan Menderes Airport", "İzmir", "Izmir", "TR");
        a("AYT", "Antalya Havalimanı", "Antalya Airport", "Antalya", "Antalya", "TR");
        a("DLM", "Dalaman Havalimanı", "Dalaman Airport", "Dalaman", "Dalaman", "TR");
        a("BJV", "Milas-Bodrum Havalimanı", "Milas-Bodrum Airport", "Bodrum", "Bodrum", "TR");
        a("NAV", "Nevşehir Kapadokya Havalimanı", "Nevsehir Cappadocia Airport", "Nevşehir", "Nevsehir", "TR");
        a("ASR", "Kayseri Erkilet Havalimanı", "Kayseri Erkilet Airport", "Kayseri", "Kayseri", "TR");
        a("DNZ", "Denizli Çardak Havalimanı", "Denizli Cardak Airport", "Denizli", "Denizli", "TR");
        a("GZP", "Gazipaşa-Alanya Havalimanı", "Gazipasa-Alanya Airport", "Gazipaşa", "Gazipasa", "TR");
        a("TZX", "Trabzon Havalimanı", "Trabzon Airport", "Trabzon", "Trabzon", "TR");
        a("ECN", "Ercan Havalimanı", "Ercan Airport", "Lefkoşa", "Nicosia", "CY");
        // foreign airports the Turkish diaspora and visitors ask for
        a("CGN", "Köln Bonn Havalimanı", "Cologne Bonn Airport", "Köln", "Cologne", "DE");
        a("DUS", "Düsseldorf Havalimanı", "Dusseldorf Airport", "Düsseldorf", "Dusseldorf", "DE");
        a("MUC", "Münih Havalimanı", "Munich Airport", "Münih", "Munich", "DE");
        a("STR", "Stuttgart Havalimanı", "Stuttgart Airport", "Stuttgart", "Stuttgart", "DE");
        a("HAM", "Hamburg Havalimanı", "Hamburg Airport", "Hamburg", "Hamburg", "DE");
        a("BER", "Berlin Brandenburg Havalimanı", "Berlin Brandenburg Airport", "Berlin", "Berlin", "DE");
        a("NUE", "Nürnberg Havalimanı", "Nuremberg Airport", "Nürnberg", "Nuremberg", "DE");
        a("HAJ", "Hannover Havalimanı", "Hannover Airport", "Hannover", "Hanover", "DE");
        a("DTM", "Dortmund Havalimanı", "Dortmund Airport", "Dortmund", "Dortmund", "DE");
        a("VIE", "Viyana Havalimanı", "Vienna International Airport", "Viyana", "Vienna", "AT");
        a("SZG", "Salzburg Havalimanı", "Salzburg Airport", "Salzburg", "Salzburg", "AT");
        a("ZRH", "Zürih Havalimanı", "Zurich Airport", "Zürih", "Zurich", "CH");
        a("GVA", "Cenevre Havalimanı", "Geneva Airport", "Cenevre", "Geneva", "CH");
        a("BSL", "Basel-Mulhouse Havalimanı", "EuroAirport Basel-Mulhouse", "Basel", "Basel", "CH");
        a("AMS", "Amsterdam Schiphol Havalimanı", "Amsterdam Schiphol Airport", "Amsterdam", "Amsterdam", "NL");
        a("RTM", "Rotterdam Lahey Havalimanı", "Rotterdam The Hague Airport", "Rotterdam", "Rotterdam", "NL");
        a("BRU", "Brüksel Havalimanı", "Brussels Airport", "Brüksel", "Brussels", "BE");
        a("CDG", "Paris Charles de Gaulle Havalimanı", "Paris Charles de Gaulle Airport", "Paris", "Paris", "FR");
        a("ORY", "Paris Orly Havalimanı", "Paris Orly Airport", "Paris", "Paris", "FR");
        a("LYS", "Lyon Saint-Exupéry Havalimanı", "Lyon Saint-Exupery Airport", "Lyon", "Lyon", "FR");
        a("SXB", "Strazburg Havalimanı", "Strasbourg Airport", "Strazburg", "Strasbourg", "FR");
        a("LHR", "Londra Heathrow Havalimanı", "London Heathrow Airport", "Londra", "London", "GB");
        a("STN", "Londra Stansted Havalimanı", "London Stansted Airport", "Londra", "London", "GB");
        a("LGW", "Londra Gatwick Havalimanı", "London Gatwick Airport", "Londra", "London", "GB");
        a("MAN", "Manchester Havalimanı", "Manchester Airport", "Manchester", "Manchester", "GB");
        a("CPH", "Kopenhag Havalimanı", "Copenhagen Airport", "Kopenhag", "Copenhagen", "DK");
        a("ARN", "Stockholm Arlanda Havalimanı", "Stockholm Arlanda Airport", "Stockholm", "Stockholm", "SE");
        a("OSL", "Oslo Gardermoen Havalimanı", "Oslo Gardermoen Airport", "Oslo", "Oslo", "NO");
        a("FCO", "Roma Fiumicino Havalimanı", "Rome Fiumicino Airport", "Roma", "Rome", "IT");
        a("MXP", "Milano Malpensa Havalimanı", "Milan Malpensa Airport", "Milano", "Milan", "IT");
        a("VCE", "Venedik Marco Polo Havalimanı", "Venice Marco Polo Airport", "Venedik", "Venice", "IT");
        a("BCN", "Barselona El Prat Havalimanı", "Barcelona El Prat Airport", "Barselona", "Barcelona", "ES");
        a("MAD", "Madrid Barajas Havalimanı", "Madrid Barajas Airport", "Madrid", "Madrid", "ES");
        a("LIS", "Lizbon Havalimanı", "Lisbon Airport", "Lizbon", "Lisbon", "PT");
        a("ATH", "Atina Havalimanı", "Athens International Airport", "Atina", "Athens", "GR");
        a("SKG", "Selanik Havalimanı", "Thessaloniki Airport", "Selanik", "Thessaloniki", "GR");
        a("SKP", "Üsküp Havalimanı", "Skopje International Airport", "Üsküp", "Skopje", "MK");
        a("SJJ", "Saraybosna Havalimanı", "Sarajevo International Airport", "Saraybosna", "Sarajevo", "BA");
        a("PRN", "Priştine Havalimanı", "Pristina International Airport", "Priştine", "Pristina", "XK");
        a("TIA", "Tiran Havalimanı", "Tirana International Airport", "Tiran", "Tirana", "AL");
        a("SOF", "Sofya Havalimanı", "Sofia Airport", "Sofya", "Sofia", "BG");
        a("OTP", "Bükreş Henri Coandă Havalimanı", "Bucharest Henri Coanda Airport", "Bükreş", "Bucharest", "RO");
        a("BUD", "Budapeşte Havalimanı", "Budapest Airport", "Budapeşte", "Budapest", "HU");
        a("PRG", "Prag Havalimanı", "Prague Airport", "Prag", "Prague", "CZ");
        a("WAW", "Varşova Chopin Havalimanı", "Warsaw Chopin Airport", "Varşova", "Warsaw", "PL");
        a("SVO", "Moskova Şeremetyevo Havalimanı", "Moscow Sheremetyevo Airport", "Moskova", "Moscow", "RU");
        a("GYD", "Bakü Haydar Aliyev Havalimanı", "Baku Heydar Aliyev Airport", "Bakü", "Baku", "AZ");
        a("TBS", "Tiflis Havalimanı", "Tbilisi International Airport", "Tiflis", "Tbilisi", "GE");
        a("EBL", "Erbil Havalimanı", "Erbil International Airport", "Erbil", "Erbil", "IQ");
        a("IKA", "Tahran İmam Humeyni Havalimanı", "Tehran Imam Khomeini Airport", "Tahran", "Tehran", "IR");
        a("DXB", "Dubai Havalimanı", "Dubai International Airport", "Dubai", "Dubai", "AE");
        a("DOH", "Doha Hamad Havalimanı", "Doha Hamad International Airport", "Doha", "Doha", "QA");
        a("CAI", "Kahire Havalimanı", "Cairo International Airport", "Kahire", "Cairo", "EG");

        // regions and resorts without their own airport (the answer says why)
        region("Kapadokya", "Cappadocia", List.of("Kapadokya", "Cappadocia", "Göreme", "Goreme", "Ürgüp", "Urgup"), "NAV", "ASR");
        region("Pamukkale", "Pamukkale", List.of("Pamukkale"), "DNZ");
        region("Efes", "Ephesus", List.of("Efes", "Ephesus", "Selçuk"), "ADB");
        region("Kuşadası", "Kusadasi", List.of("Kuşadası"), "ADB");
        region("Çeşme", "Cesme", List.of("Çeşme"), "ADB");
        region("Alaçatı", "Alacati", List.of("Alaçatı"), "ADB");
        region("Ölüdeniz", "Oludeniz", List.of("Ölüdeniz"), "DLM");
        region("Fethiye", "Fethiye", List.of("Fethiye"), "DLM");
        region("Marmaris", "Marmaris", List.of("Marmaris"), "DLM");
        region("Göcek", "Gocek", List.of("Göcek"), "DLM");
        region("Kaş", "Kas", List.of("Kaş", "Kalkan"), "DLM", "AYT");
        city("Bodrum", "Bodrum", List.of("Bodrum"), "BJV");
        region("Alanya", "Alanya", List.of("Alanya"), "GZP", "AYT");
        region("Side", "Side", List.of("Side", "Manavgat"), "AYT");
        region("Belek", "Belek", List.of("Belek"), "AYT");
        region("Kemer", "Kemer", List.of("Kemer"), "AYT");
        region("Uzungöl", "Uzungol", List.of("Uzungöl"), "TZX");

        // cities by their Turkish, English and local names
        city("İstanbul", "Istanbul", List.of("İstanbul", "Constantinople"), "IST", "SAW");
        city("Lefkoşa", "Nicosia", List.of("Lefkoşa", "Nicosia", "Ercan", "KKTC", "Kıbrıs"), "ECN");
        city("Köln", "Cologne", List.of("Köln", "Koeln", "Cologne", "Bonn"), "CGN");
        city("Düsseldorf", "Dusseldorf", List.of("Düsseldorf", "Duesseldorf"), "DUS");
        city("Münih", "Munich", List.of("Münih", "München", "Muenchen", "Munich"), "MUC");
        city("Stuttgart", "Stuttgart", List.of("Stuttgart"), "STR");
        city("Hamburg", "Hamburg", List.of("Hamburg"), "HAM");
        city("Berlin", "Berlin", List.of("Berlin"), "BER");
        city("Nürnberg", "Nuremberg", List.of("Nürnberg", "Nuernberg", "Nuremberg"), "NUE");
        city("Hannover", "Hanover", List.of("Hannover", "Hanover"), "HAJ");
        city("Dortmund", "Dortmund", List.of("Dortmund"), "DTM");
        city("Viyana", "Vienna", List.of("Viyana", "Wien", "Vienna"), "VIE");
        city("Salzburg", "Salzburg", List.of("Salzburg"), "SZG");
        city("Zürih", "Zurich", List.of("Zürih", "Zürich", "Zurich"), "ZRH");
        city("Cenevre", "Geneva", List.of("Cenevre", "Genève", "Genf", "Geneva"), "GVA");
        city("Basel", "Basel", List.of("Basel", "Bâle"), "BSL");
        city("Amsterdam", "Amsterdam", List.of("Amsterdam"), "AMS");
        city("Rotterdam", "Rotterdam", List.of("Rotterdam"), "RTM");
        city("Brüksel", "Brussels", List.of("Brüksel", "Bruxelles", "Brussel", "Brussels"), "BRU");
        city("Paris", "Paris", List.of("Paris"), "CDG", "ORY");
        city("Lyon", "Lyon", List.of("Lyon"), "LYS");
        city("Strazburg", "Strasbourg", List.of("Strazburg", "Strasbourg", "Straßburg"), "SXB");
        city("Londra", "London", List.of("Londra", "London"), "LHR", "STN", "LGW");
        city("Manchester", "Manchester", List.of("Manchester"), "MAN");
        city("Kopenhag", "Copenhagen", List.of("Kopenhag", "København", "Copenhagen"), "CPH");
        city("Stockholm", "Stockholm", List.of("Stockholm"), "ARN");
        city("Oslo", "Oslo", List.of("Oslo"), "OSL");
        city("Roma", "Rome", List.of("Roma", "Rome"), "FCO");
        city("Milano", "Milan", List.of("Milano", "Milan"), "MXP");
        city("Venedik", "Venice", List.of("Venedik", "Venezia", "Venice"), "VCE");
        city("Barselona", "Barcelona", List.of("Barselona", "Barcelona"), "BCN");
        city("Madrid", "Madrid", List.of("Madrid"), "MAD");
        city("Lizbon", "Lisbon", List.of("Lizbon", "Lisboa", "Lisbon"), "LIS");
        city("Atina", "Athens", List.of("Atina", "Athína", "Athens"), "ATH");
        city("Selanik", "Thessaloniki", List.of("Selanik", "Thessaloniki", "Saloniki"), "SKG");
        city("Üsküp", "Skopje", List.of("Üsküp", "Skopje"), "SKP");
        city("Saraybosna", "Sarajevo", List.of("Saraybosna", "Sarajevo"), "SJJ");
        city("Priştine", "Pristina", List.of("Priştine", "Prishtina", "Pristina"), "PRN");
        city("Tiran", "Tirana", List.of("Tiran", "Tirana", "Tiranë"), "TIA");
        city("Sofya", "Sofia", List.of("Sofya", "Sofia"), "SOF");
        city("Bükreş", "Bucharest", List.of("Bükreş", "București", "Bucharest"), "OTP");
        city("Budapeşte", "Budapest", List.of("Budapeşte", "Budapest"), "BUD");
        city("Prag", "Prague", List.of("Prag", "Praha", "Prague"), "PRG");
        city("Varşova", "Warsaw", List.of("Varşova", "Warszawa", "Warsaw"), "WAW");
        city("Moskova", "Moscow", List.of("Moskova", "Moskva", "Moscow"), "SVO");
        city("Bakü", "Baku", List.of("Bakü", "Baku", "Bakı"), "GYD");
        city("Tiflis", "Tbilisi", List.of("Tiflis", "Tbilisi"), "TBS");
        city("Erbil", "Erbil", List.of("Erbil", "Arbil", "Hewlêr"), "EBL");
        city("Tahran", "Tehran", List.of("Tahran", "Tehran", "Teheran"), "IKA");
        city("Dubai", "Dubai", List.of("Dubai", "Dubay"), "DXB");
        city("Doha", "Doha", List.of("Doha"), "DOH");
        city("Kahire", "Cairo", List.of("Kahire", "Cairo", "Kairo"), "CAI");
    }

    private PlaceAliases() {}

    /** Same folding as FlightPlacesService.fold plus ß and ø, so "Köln", "KOLN" and "koln" meet. */
    static String fold(String s) {
        if (s == null) return "";
        String n = s.trim().replace("ß", "ss").replace('ø', 'o').replace('Ø', 'O');
        n = Normalizer.normalize(n, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return n.replace('ı', 'i').replace('İ', 'I').toLowerCase(Locale.ROOT);
    }

    /** Aliases whose spelling equals the query or starts with it (queries of 3+ letters), each alias once, exact first. */
    static List<Alias> find(String query) {
        String q = fold(query);
        if (q.length() < 2) return List.of();
        List<Alias> exact = new ArrayList<>();
        List<Alias> prefix = new ArrayList<>();
        for (Map.Entry<String, Alias> e : ALIASES.entrySet()) {
            if (e.getKey().equals(q)) { if (!exact.contains(e.getValue())) exact.add(e.getValue()); }
            else if (q.length() >= 3 && e.getKey().startsWith(q) && !prefix.contains(e.getValue())) prefix.add(e.getValue());
        }
        prefix.removeAll(exact);
        List<Alias> out = new ArrayList<>(exact);
        out.addAll(prefix);
        return out;
    }

    /** "Kapadokya için en yakın: Nevşehir, Kayseri" / "Nearest to Cappadocia: Nevsehir, Kayseri"; null for a city alias. */
    static String reason(Alias al, boolean en) {
        if (!al.region()) return null;
        List<String> cities = new ArrayList<>();
        for (String i : al.iatas()) {
            Airport ap = AIRPORTS.get(i);
            if (ap != null && !cities.contains(ap.city(en))) cities.add(ap.city(en));
        }
        String list = String.join(", ", cities);
        return en ? "Nearest to " + al.labelEn() + ": " + list : al.labelTr() + " için en yakın: " + list;
    }

    /** GET /api/place-aliases: for the bus, hotel and planner boxes (city names in Turkish, the values of those boxes). */
    public static List<Hit> hits(String query, boolean en) {
        List<Hit> out = new ArrayList<>();
        for (Alias al : find(query)) {
            List<String> cities = new ArrayList<>();
            for (String i : al.iatas()) {
                Airport ap = AIRPORTS.get(i);
                if (ap != null && "TR".equals(ap.country()) && !cities.contains(ap.cityTr())) cities.add(ap.cityTr());
            }
            if (!al.region() && cities.isEmpty()) {
                Airport ap = AIRPORTS.get(al.iatas().get(0));
                if (ap != null) cities.add(ap.cityTr());
            }
            out.add(new Hit(en ? al.labelEn() : al.labelTr(), cities, al.iatas(), reason(al, en)));
        }
        return out;
    }

    static Airport airport(String iata) { return iata == null ? null : AIRPORTS.get(iata.toUpperCase(Locale.ROOT)); }
}
