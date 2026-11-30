package com.waylo.crmservice.service;

import java.text.Normalizer;
import java.util.Locale;

/** Place name keys, same rule as hotel-service PlaceNames: trim, Turkish letters to ASCII, lower case, no diacritics. */
public final class PlaceKeys {

    private PlaceKeys() {}

    /** Folded key, or null for null / blank input. */
    public static String fold(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        if (trimmed.isEmpty()) return null;
        StringBuilder sb = new StringBuilder(trimmed.length());
        for (int i = 0; i < trimmed.length(); i++) {
            char c = trimmed.charAt(i);
            switch (c) {
                case '\u0130', '\u0131' -> sb.append('i');
                case '\u015E', '\u015F' -> sb.append('s');
                case '\u011E', '\u011F' -> sb.append('g');
                case '\u00DC', '\u00FC' -> sb.append('u');
                case '\u00D6', '\u00F6' -> sb.append('o');
                case '\u00C7', '\u00E7' -> sb.append('c');
                default -> sb.append(c);
            }
        }
        String lower = sb.toString().toLowerCase(Locale.ROOT);
        return Normalizer.normalize(lower, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
    }
}
