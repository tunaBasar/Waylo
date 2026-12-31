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

    private CountWords() {
    }

    public static String of(String description, MailText t) {
        if (description == null || !t.english()) return description;
        String s = PER_PERSON.matcher(description).replaceAll("per person");
        s = DATE.matcher(s).replaceAll("$1/$2/$3");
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
