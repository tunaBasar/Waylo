package com.waylo.packagebookingservice.service;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * DECISIONS-3112-CONTRACT 7.1 company invoice rules, pure and static. A company (şirket) has a 10 digit Vergi Kimlik
 * Numarası with the GİB checksum, a sole trader (şahıs şirketi) uses the 11 digit T.C. kimlik numarası with its checksum.
 * Same algorithms as payment-service PayoutProfileRules (the business payout profile). Messages never contain the value.
 */
public final class InvoiceRules {

    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    private InvoiceRules() {}

    /** Digits only, spaces removed; null stays null. */
    public static String normalizeTaxNumber(String raw) {
        return raw == null ? null : raw.replaceAll("\\s", "");
    }

    /** 10 digits: VKN checksum, 11 digits: TCKN checksum. */
    public static boolean validTaxNumber(String value) {
        if (value == null) return false;
        if (value.length() == 10) return validVkn(value);
        if (value.length() == 11) return PassengerIdentity.validTckn(value);
        return false;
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

    public static boolean validEmail(String value) {
        return value != null && value.length() <= 254 && EMAIL.matcher(value).matches();
    }

    /** Field name of the first wrong field, null when everything is right. Values are trimmed by the caller. */
    public static String firstInvalidField(String title, String taxOffice, String taxNumber, String address, String email) {
        if (title == null || title.length() < 2 || title.length() > 200) return "title";
        if (taxOffice == null || taxOffice.length() < 2 || taxOffice.length() > 100) return "taxOffice";
        if (!validTaxNumber(taxNumber)) return "taxNumber";
        if (address == null || address.length() < 5 || address.length() > 255) return "address";
        if (!validEmail(email)) return "email";
        return null;
    }

    /** Turkish text of a wrong field (the web and app show the same texts before sending). */
    public static String message(String field) {
        return switch (field) {
            case "title" -> "Unvanı yazın (2 ile 200 karakter).";
            case "taxOffice" -> "Vergi dairesini yazın.";
            case "taxNumber" -> "Vergi numarası geçerli değil. Şirketler 10 haneli vergi numarasını, şahıs şirketleri 11 haneli T.C. kimlik numarasını yazar.";
            case "address" -> "Adres 5 ile 255 karakter arasında olmalı.";
            case "email" -> "Geçerli bir e-posta adresi yazın.";
            default -> "Fatura bilgisi geçerli değil.";
        };
    }

    static String trim(String s) {
        if (s == null) return null;
        String t = s.trim().replaceAll("\\s+", " ");
        return t.isEmpty() ? null : t;
    }

    static String lowerEmail(String s) {
        String t = trim(s);
        return t == null ? null : t.toLowerCase(Locale.ROOT);
    }
}
