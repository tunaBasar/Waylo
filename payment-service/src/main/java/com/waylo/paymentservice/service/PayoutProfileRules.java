package com.waylo.paymentservice.service;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * IYZICO-CONTRACT.md 2.2 rules, pure and static. Messages never contain the checked value (TCKN, VKN, phone).
 */
public final class PayoutProfileRules {

    private static final Locale TR = Locale.forLanguageTag("tr-TR");
    private static final Pattern E164 = Pattern.compile("^\\+[1-9][0-9]{7,14}$");

    private PayoutProfileRules() {}

    /** T.C. kimlik no: 11 digits, first not 0, digit 10 and 11 checksums (the BUS passenger rule). */
    public static boolean validTckn(String value) {
        if (value == null || !value.matches("[1-9][0-9]{10}")) return false;
        int[] d = value.chars().map(c -> c - '0').toArray();
        int odd = d[0] + d[2] + d[4] + d[6] + d[8];
        int even = d[1] + d[3] + d[5] + d[7];
        int d10 = Math.floorMod(odd * 7 - even, 10);
        if (d10 != d[9]) return false;
        int sum = 0;
        for (int i = 0; i < 10; i++) sum += d[i];
        return sum % 10 == d[10];
    }

    /** Vergi kimlik no: 10 digits with the GİB checksum on the last digit. */
    public static boolean validVkn(String value) {
        if (value == null || !value.matches("[0-9]{10}")) return false;
        int sum = 0;
        for (int i = 0; i < 9; i++) {
            int t = (value.charAt(i) - '0' + 9 - i) % 10;
            int v = (int) ((t * (1L << (9 - i))) % 9);
            if (t != 0 && v == 0) v = 9;
            sum += v;
        }
        return (10 - sum % 10) % 10 == value.charAt(9) - '0';
    }

    /**
     * Normalises a mobile number to E.164, +90 default: "0532 123 45 67", "532 123 45 67" and "+905321234567" all give
     * +905321234567. Returns null when the result is not E.164.
     */
    public static String normalizeGsm(String value) {
        if (value == null) return null;
        String s = value.replaceAll("[\\s()\\-.]", "");
        if (s.startsWith("00")) s = "+" + s.substring(2);
        else if (s.startsWith("0")) s = "+90" + s.substring(1);
        else if (!s.startsWith("+")) s = "+90" + s;
        return E164.matcher(s).matches() ? s : null;
    }

    /** iyzico refuses reserved test TLDs and a "+" in the local part (D104). Call after the format check. */
    public static boolean acceptableEmail(String email) {
        if (email == null) return false;
        int at = email.lastIndexOf('@');
        if (at < 1) return false;
        if (email.substring(0, at).indexOf('+') >= 0) return false;
        String domain = email.substring(at + 1);
        String tld = domain.substring(domain.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT);
        return !java.util.Set.of("test", "example", "invalid", "localhost", "local").contains(tld);
    }

    public static boolean validAddress(String value) {
        return value != null && value.trim().length() >= 5 && value.trim().length() <= 255;
    }

    /** Turkish case-insensitive name comparison, whitespace collapsed ("ŞAHİN TURİZM" equals "Şahin  turizm"). */
    public static boolean sameName(String a, String b) {
        if (a == null || b == null) return false;
        return canonical(a).equals(canonical(b));
    }

    static String canonical(String s) {
        return s.trim().replaceAll("\\s+", " ").toUpperCase(TR);
    }
}
