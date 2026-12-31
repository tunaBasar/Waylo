package com.waylo.notificationservice.text;

import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Contract 9.3 (hog, agreed with giraffe, docs/contracts/I18N-GLOSSARY.md): item descriptions are built in Turkish
 * by the selling services ("3 gece, 1 oda, 2 yetişkin"). For English readers the counted words become English,
 * singular or plural by the number; everything else in the description stays as written.
 */
public final class CountWords {

    /** Turkish word to {singular, plural}. Turkish keeps the singular after a number. */
    static final Map<String, String[]> WORDS = Map.of(
            "gece", new String[] {"night", "nights"},
            "gün", new String[] {"day", "days"},
            "oda", new String[] {"room", "rooms"},
            "yetişkin", new String[] {"adult", "adults"},
            "çocuk", new String[] {"child", "children"},
            "bebek", new String[] {"infant", "infants"},
            "yolcu", new String[] {"passenger", "passengers"},
            "koltuk", new String[] {"seat", "seats"},
            "kişi", new String[] {"person", "people"},
            "araç", new String[] {"car", "cars"});

    private static final Pattern COUNTED = Pattern.compile(
            "(?<![\\p{L}\\d])(\\d+) (gece|gün|oda|yetişkin|çocuk|bebek|yolcu|koltuk|kişi|araç)(?!\\p{L})");
    private static final Pattern PER_PERSON = Pattern.compile("(?<!\\p{L})kişi başı(?!\\p{L})");
    /** dd.MM.yyyy in a description (hotel stay, tour departure) becomes dd/MM/yyyy as everywhere in English mails. */
    private static final Pattern DATE = Pattern.compile("(?<!\\d)(\\d{2})\\.(\\d{2})\\.(\\d{4})(?!\\d)");
    private static final Pattern BOARDING = Pattern.compile(", biniş ");
    private static final Pattern SEATS = Pattern.compile(", koltuk ([0-9A-Z]+(?:, [0-9A-Z]+)*)$");
    /** A car item: "Fiat Egea veya benzeri (Ekonomi, Manuel)" (Vehicle.exampleModel, OrderServiceImpl.carCategoryLabel). */
    private static final Pattern CAR = Pattern.compile(" veya benzeri \\((Ekonomi|Kompakt|Orta|Büyük|Buyuk|SUV|Minivan|Van|Lüks|Luks), (Otomatik|Manuel)\\)");
    /** Same English as web en.json. */
    static final Map<String, String> CAR_WORDS = Map.ofEntries(Map.entry("Ekonomi", "Economy"), Map.entry("Kompakt", "Compact"),
            Map.entry("Orta", "Middle"), Map.entry("Büyük", "Large"), Map.entry("Buyuk", "Large"), Map.entry("SUV", "SUV"),
            Map.entry("Minivan", "Minivan"), Map.entry("Van", "Van"), Map.entry("Lüks", "Luxury"), Map.entry("Luks", "Luxury"),
            Map.entry("Otomatik", "Automatic"), Map.entry("Manuel", "Manual"));

    private CountWords() {
    }

    public static String of(String description, MailText t) {
        if (description == null || !t.english()) return description;
        String s = PER_PERSON.matcher(description).replaceAll("per person");
        s = DATE.matcher(s).replaceAll("$1/$2/$3");
        // bus and flight items (OrderServiceImpl.busDescription/flightDescription): the stop name stays as written
        s = BOARDING.matcher(s).replaceAll(", boarding at ");
        Matcher seats = SEATS.matcher(s);
        if (seats.find()) {
            String list = seats.group(1);
            s = s.substring(0, seats.start()) + (list.contains(",") ? ", seats " : ", seat ") + list + s.substring(seats.end());
        }
        Matcher car = CAR.matcher(s);
        if (car.find()) {
            s = s.substring(0, car.start()) + " or similar (" + CAR_WORDS.get(car.group(1)) + ", " + CAR_WORDS.get(car.group(2)) + ")"
                    + s.substring(car.end());
        }
        Matcher m = COUNTED.matcher(s);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            String[] en = WORDS.get(m.group(2));
            m.appendReplacement(sb, Matcher.quoteReplacement(m.group(1) + " " + ("1".equals(m.group(1)) ? en[0] : en[1])));
        }
        m.appendTail(sb);
        return sb.toString();
    }
}
