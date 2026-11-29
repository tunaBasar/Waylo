package com.waylo.busservice.rules;

import com.waylo.busservice.dto.BusDtos.PassengerItem;
import com.waylo.busservice.exception.ApiException;
import org.springframework.http.HttpStatus;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * U-ETDS passenger identity rules: a T.C. kimlik no (TCKN) or a passport with an ISO nationality (not TR).
 * Pure functions. Messages carry the passenger index and seat, never the identity value.
 */
public final class PassengerIdentity {

    public static final String TCKN = "TCKN";
    public static final String PASSPORT = "PASSPORT";
    private static final Set<String> COUNTRIES = Set.of(Locale.getISOCountries());

    private PassengerIdentity() { }

    /** Normalized identity of one passenger. nationality is null for TCKN. */
    public record Identity(String type, String number, String nationality) { }

    /** Validates every passenger and rejects the same identity twice. Returns the normalized identities in order. */
    public static List<Identity> validateAll(List<PassengerItem> passengers) {
        List<Identity> result = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < passengers.size(); i++) {
            PassengerItem p = passengers.get(i);
            Identity id = normalize(i, p.seatNo(), p.identityType(), p.identityNumber(), p.nationality());
            if (!seen.add(id.type() + ":" + id.number())) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "DUPLICATE_IDENTITY",
                        "Passenger " + (i + 1) + " (seat " + p.seatNo() + "): the same identity appears twice in this booking");
            }
            result.add(id);
        }
        return result;
    }

    public static Identity normalize(int index, int seatNo, String type, String number, String nationality) {
        String who = "Passenger " + (index + 1) + " (seat " + seatNo + "): ";
        if (type == null || number == null || number.isBlank()) {
            throw invalid(who + "identityType and identityNumber are required");
        }
        if (TCKN.equals(type)) {
            String n = number.trim();
            if (!validTckn(n)) throw invalid(who + "invalid T.C. kimlik number");
            return new Identity(TCKN, n, null);
        }
        if (PASSPORT.equals(type)) {
            String n = number.replace(" ", "").toUpperCase(Locale.ROOT);
            if (!n.matches("[A-Z0-9]{5,20}")) throw invalid(who + "passport number must be 5 to 20 letters or digits");
            String nat = nationality == null ? "" : nationality.trim().toUpperCase(Locale.ROOT);
            if (nat.equals("TR") || !COUNTRIES.contains(nat)) {
                throw invalid(who + "nationality must be an ISO 3166-1 alpha-2 code other than TR");
            }
            return new Identity(PASSPORT, n, nat);
        }
        throw invalid(who + "identityType must be TCKN or PASSPORT");
    }

    /** 11 digits, first digit not 0, both check digits correct. */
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

    /** Customer-facing mask: TCKN "*******1234", passport "****5678". Legacy rows without a type are masked like TCKN. */
    public static String mask(String type, String number) {
        if (number == null || number.isEmpty()) return null;
        String last = number.length() <= 4 ? number : number.substring(number.length() - 4);
        return (PASSPORT.equals(type) ? "****" : "*******") + last;
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_IDENTITY", message);
    }
}
