package com.waylo.hotelservice.quickroom;

import java.text.Normalizer;
import java.util.Locale;
import java.util.function.Predicate;

/** D137: a code from a name, "Deniz Manzaralı Çift" becomes DENIZ_MANZARALI_CIFT; unique per hotel with _2, _3 ... */
public final class CodeFromName {

    private CodeFromName() {}

    static final int MAX = 30;

    public static String base(String name, String fallback) {
        String s = name == null ? "" : name.trim()
                .replace('ı', 'i').replace('İ', 'I').replace('ğ', 'g').replace('Ğ', 'G')
                .replace('ü', 'u').replace('Ü', 'U').replace('ş', 's').replace('Ş', 'S')
                .replace('ö', 'o').replace('Ö', 'O').replace('ç', 'c').replace('Ç', 'C');
        s = Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        s = s.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]+", "_").replaceAll("^_+|_+$", "");
        if (s.length() > MAX) s = s.substring(0, MAX).replaceAll("_+$", "");
        return s.length() >= 2 ? s : fallback;
    }

    /** The first free of base, base_2, base_3 ... (cut so that it stays at most 30 characters). */
    public static String unique(String base, Predicate<String> taken) {
        if (!taken.test(base)) return base;
        for (int n = 2; n < 1000; n++) {
            String suffix = "_" + n;
            String head = base.length() + suffix.length() > MAX ? base.substring(0, MAX - suffix.length()) : base;
            String c = head + suffix;
            if (!taken.test(c)) return c;
        }
        throw new IllegalStateException("No free code for " + base);
    }
}
