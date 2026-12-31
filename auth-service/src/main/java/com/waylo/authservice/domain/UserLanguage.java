package com.waylo.authservice.domain;

import java.util.Locale;
import java.util.Set;

/** DECISIONS-3112 9.3: the languages an account can choose. Empty or unknown input is "not chosen". */
public final class UserLanguage {

    public static final Set<String> SUPPORTED = Set.of("tr", "en");

    private UserLanguage() {}

    /** "tr", "en" or null. Accepts "EN" and "en-GB". */
    public static String normalize(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String s = raw.trim().toLowerCase(Locale.ROOT);
        int dash = s.indexOf('-');
        if (dash > 0) s = s.substring(0, dash);
        return SUPPORTED.contains(s) ? s : null;
    }
}
