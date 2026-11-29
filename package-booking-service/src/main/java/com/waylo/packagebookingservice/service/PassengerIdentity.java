package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.exception.InvalidIdentityException;

import java.util.Locale;
import java.util.Set;

/**
 * Passenger identity rules shared by bus (U-ETDS) and domestic flight (SHGM) passengers (PASSENGER-IDENTITY-CONTRACT.md):
 * TCKN with checksum, or a passport with an ISO 3166-1 alpha-2 nationality other than TR. Error messages start with the
 * caller's "who" prefix and never contain the identity value.
 */
public final class PassengerIdentity {

    public static final String TCKN = "TCKN";
    public static final String PASSPORT = "PASSPORT";
    private static final Set<String> COUNTRIES = Set.of(Locale.getISOCountries());

    /** Normalized identity: TCKN trimmed, passport upper-cased without spaces, nationality null for TCKN. */
    public record Identity(String type, String number, String nationality) {}

    private PassengerIdentity() { }

    public static Identity normalize(String who, String type, String number, String nationality) {
        if (type == null || number == null || number.isBlank()) {
            throw invalid(who + "identityType and identityNumber are required");
        }
        if (TCKN.equals(type)) {
            String n = number.trim();
            if (!validTckn(n)) throw invalid(who + "invalid T.C. kimlik number");
            return new Identity(type, n, null);
        }
        if (PASSPORT.equals(type)) {
            String n = number.replace(" ", "").toUpperCase(Locale.ROOT);
            if (!n.matches("[A-Z0-9]{5,20}")) throw invalid(who + "passport number must be 5 to 20 letters or digits");
            String nat = nationality == null ? "" : nationality.trim().toUpperCase(Locale.ROOT);
            if (nat.equals("TR") || !COUNTRIES.contains(nat)) {
                throw invalid(who + "nationality must be an ISO 3166-1 alpha-2 code other than TR");
            }
            return new Identity(type, n, nat);
        }
        throw invalid(who + "identityType must be TCKN or PASSPORT");
    }

    public static boolean validTckn(String s) {
        if (s == null || !s.matches("[1-9][0-9]{10}")) return false;
        int[] d = new int[11];
        for (int i = 0; i < 11; i++) d[i] = s.charAt(i) - '0';
        int odd = d[0] + d[2] + d[4] + d[6] + d[8];
        int even = d[1] + d[3] + d[5] + d[7];
        if (Math.floorMod(odd * 7 - even, 10) != d[9]) return false;
        int sum = 0;
        for (int i = 0; i < 10; i++) sum += d[i];
        return sum % 10 == d[10];
    }

    /** Customer-facing mask: TCKN "*******1234", passport "****5678" (same as bus-service). */
    public static String mask(String type, String number) {
        if (number == null || number.isEmpty()) return null;
        String last = number.length() <= 4 ? number : number.substring(number.length() - 4);
        return (PASSPORT.equals(type) ? "****" : "*******") + last;
    }

    private static InvalidIdentityException invalid(String message) {
        return new InvalidIdentityException("INVALID_IDENTITY", message);
    }
}
