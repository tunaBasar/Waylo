package com.waylo.carrentalservice.util;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;

/** Case, Turkish-letter and diacritic insensitive place matching and ranking (same rule as hotel-service PlaceNames). */
public final class PlaceSearch {

    public static final int NO_MATCH = -1;

    private PlaceSearch() {
    }

    /** Trimmed, Turkish letters folded to ASCII, lower-cased (Locale.ROOT), other diacritics stripped. Blank gives null. */
    public static String fold(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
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

    /** 0 exact, 1 prefix of the field, 2 prefix of a word, 3 contains (query 3+ chars), else NO_MATCH. Both args folded. */
    public static int rank(String foldedQuery, String foldedField) {
        if (foldedQuery == null || foldedField == null) {
            return NO_MATCH;
        }
        if (foldedField.equals(foldedQuery)) {
            return 0;
        }
        if (foldedField.startsWith(foldedQuery)) {
            return 1;
        }
        for (String word : foldedField.split("[^\\p{L}\\p{N}]+")) {
            if (!word.isEmpty() && word.startsWith(foldedQuery)) {
                return 2;
            }
        }
        return foldedQuery.length() >= 3 && foldedField.contains(foldedQuery) ? 3 : NO_MATCH;
    }

    /** Best rank over the given raw fields (folds them), NO_MATCH when none matches. */
    public static int bestRank(String rawQuery, List<String> rawFields) {
        String q = fold(rawQuery);
        int best = NO_MATCH;
        for (String f : rawFields) {
            int r = rank(q, fold(f));
            if (r != NO_MATCH && (best == NO_MATCH || r < best)) {
                best = r;
            }
        }
        return best;
    }
}
