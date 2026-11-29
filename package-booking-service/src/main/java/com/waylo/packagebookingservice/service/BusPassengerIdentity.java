package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.BusHoldClient;
import com.waylo.packagebookingservice.dto.BusOrderCreateRequest;
import com.waylo.packagebookingservice.exception.InvalidIdentityException;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Early validation of bus passenger identities (same rules and codes as bus-service, U-ETDS): TCKN with checksum, or
 * a passport with an ISO 3166-1 alpha-2 nationality other than TR. Messages carry index and seat, never the value.
 */
public final class BusPassengerIdentity {

    private static final Set<String> COUNTRIES = Set.of(Locale.getISOCountries());

    private BusPassengerIdentity() { }

    /** Validates, normalizes and maps the passengers for the bus hold call. */
    public static List<BusHoldClient.Passenger> toHoldPassengers(List<BusOrderCreateRequest.Passenger> passengers) {
        List<BusHoldClient.Passenger> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < passengers.size(); i++) {
            BusOrderCreateRequest.Passenger p = passengers.get(i);
            String who = "Passenger " + (i + 1) + " (seat " + p.seatNo() + "): ";
            String type = p.identityType();
            String number = p.identityNumber();
            String nationality = null;
            if (type == null || number == null || number.isBlank()) {
                throw invalid(who + "identityType and identityNumber are required");
            }
            if ("TCKN".equals(type)) {
                number = number.trim();
                if (!validTckn(number)) throw invalid(who + "invalid T.C. kimlik number");
            } else if ("PASSPORT".equals(type)) {
                number = number.replace(" ", "").toUpperCase(Locale.ROOT);
                if (!number.matches("[A-Z0-9]{5,20}")) throw invalid(who + "passport number must be 5 to 20 letters or digits");
                nationality = p.nationality() == null ? "" : p.nationality().trim().toUpperCase(Locale.ROOT);
                if (nationality.equals("TR") || !COUNTRIES.contains(nationality)) {
                    throw invalid(who + "nationality must be an ISO 3166-1 alpha-2 code other than TR");
                }
            } else {
                throw invalid(who + "identityType must be TCKN or PASSPORT");
            }
            if (!seen.add(type + ":" + number)) {
                throw new InvalidIdentityException("DUPLICATE_IDENTITY",
                        who + "the same identity appears twice in this booking");
            }
            out.add(new BusHoldClient.Passenger(p.seatNo(), p.name().trim(), p.gender(), type, number, nationality));
        }
        return out;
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

    private static InvalidIdentityException invalid(String message) {
        return new InvalidIdentityException("INVALID_IDENTITY", message);
    }
}
