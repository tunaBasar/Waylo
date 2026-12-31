package com.waylo.carrentalservice.rules;

/**
 * Tax numbers of a TAX_CERTIFICATE (PERSONA-FIXES-CONTRACT 5.3): a VKN (10 digits, GİB checksum) or a T.C. kimlik
 * number (11 digits, two check digits). Same rules as PayoutProfileRules in payment-service.
 */
public final class TaxNumbers {

    public static final String INVALID_MESSAGE = "Geçerli bir vergi ya da T.C. kimlik numarası girin.";

    private TaxNumbers() { }

    /** The number without spaces, as stored and compared. */
    public static String normalize(String value) {
        return value == null ? "" : value.replaceAll("\\s", "");
    }

    public static boolean valid(String value) {
        String v = normalize(value);
        return validVkn(v) || validTckn(v);
    }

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

    public static boolean validTckn(String value) {
        if (value == null || !value.matches("[1-9][0-9]{10}")) return false;
        int[] d = value.chars().map(c -> c - '0').toArray();
        int odd = d[0] + d[2] + d[4] + d[6] + d[8];
        int even = d[1] + d[3] + d[5] + d[7];
        if (Math.floorMod(odd * 7 - even, 10) != d[9]) return false;
        int sum = 0;
        for (int i = 0; i < 10; i++) sum += d[i];
        return sum % 10 == d[10];
    }
}
