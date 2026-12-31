package com.waylo.notificationservice.text;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.format.DateTimeFormatter;
import java.util.Collections;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * DECISIONS-3112 9.3: customer mail and push texts in the recipient's language, the same way as the web and the app:
 * the key is the exact Turkish text, {@code i18n/mail-en.json} holds the English, a missing entry falls back to Turkish.
 * Placeholders {@code {name}} are filled from name/value pairs. Mails to companies and to operations stay Turkish
 * (they use {@link #TR}).
 */
public final class MailText {

    public static final MailText TR = new MailText("tr");
    public static final MailText EN = new MailText("en");

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{(\\w+)}");
    private static final Map<String, String> EN_DICT = load();

    private final String lang;

    private MailText(String lang) {
        this.lang = lang;
    }

    /** "en" (also "EN", "en-GB") gives English, everything else (null, empty, unknown) Turkish. */
    public static MailText of(String language) {
        if (language == null) return TR;
        String s = language.trim().toLowerCase(Locale.ROOT);
        return s.equals("en") || s.startsWith("en-") ? EN : TR;
    }

    public String lang() { return lang; }

    public boolean english() { return this == EN; }

    /** What a notification row stores: "en", or null for Turkish (as all rows before 9.3). */
    public String stored() { return english() ? "en" : null; }

    /** The text in this language; pairs fill the placeholders: {@code t("Sipariş no: {id}", "id", orderId)}. */
    public String t(String turkish, Object... pairs) {
        String text = turkish;
        if (english()) {
            String en = EN_DICT.get(turkish);
            if (en != null && !en.isBlank()) text = en;
        }
        return fill(text, pairs);
    }

    static String fill(String text, Object... pairs) {
        if (pairs == null || pairs.length == 0) return text;
        Map<String, String> values = new java.util.HashMap<>();
        for (int i = 0; i + 1 < pairs.length; i += 2) values.put(String.valueOf(pairs[i]), String.valueOf(pairs[i + 1]));
        Matcher m = PLACEHOLDER.matcher(text);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            String v = values.get(m.group(1));
            m.appendReplacement(sb, Matcher.quoteReplacement(v == null ? m.group() : v));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    private DecimalFormat number() {
        Locale l = english() ? Locale.UK : Locale.forLanguageTag("tr-TR");
        return new DecimalFormat("#,##0.00", DecimalFormatSymbols.getInstance(l));
    }

    /** Turkish "5.280,00 TL" / "5.280,00 EUR"; English "₺5,280.00" / "5,280.00 EUR" (glossary: the lira first). */
    public String money(BigDecimal v, String currency) {
        String n = number().format(scale(v));
        boolean lira = currency == null || "TRY".equals(currency);
        if (english()) return lira ? "₺" + n : n + " " + currency;
        return n + " " + (lira ? "TL" : currency);
    }

    /** Turkish "₺5.800,00" / "5.800,00 EUR"; English "₺5,800.00" / "5,800.00 EUR". */
    public String lira(BigDecimal v, String currency) {
        String n = number().format(scale(v));
        return currency == null || "TRY".equals(currency) ? "₺" + n : n + " " + currency;
    }

    private static BigDecimal scale(BigDecimal v) {
        return (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_EVEN);
    }

    /** dd.MM.yyyy in Turkish, dd/MM/yyyy in English (en-GB). */
    public DateTimeFormatter date() {
        return DateTimeFormatter.ofPattern(english() ? "dd/MM/yyyy" : "dd.MM.yyyy");
    }

    /** dd.MM.yyyy HH:mm in Turkish, dd/MM/yyyy HH:mm in English. */
    public DateTimeFormatter dateTime() {
        return DateTimeFormatter.ofPattern(english() ? "dd/MM/yyyy HH:mm" : "dd.MM.yyyy HH:mm");
    }

    /** "5 Ocak" / "5 January". */
    public DateTimeFormatter dayMonth() {
        return DateTimeFormatter.ofPattern("d MMMM", english() ? Locale.UK : Locale.forLanguageTag("tr-TR"));
    }

    /** The dictionary (Turkish key to English), for tests. */
    public static Map<String, String> englishDictionary() {
        return EN_DICT;
    }

    private static Map<String, String> load() {
        try (InputStream in = MailText.class.getResourceAsStream("/i18n/mail-en.json")) {
            if (in == null) return Map.of();
            return Collections.unmodifiableMap(new ObjectMapper().readValue(in, new TypeReference<java.util.LinkedHashMap<String, String>>() {}));
        } catch (IOException e) {
            throw new UncheckedIOException("i18n/mail-en.json is not valid", e);
        }
    }
}
