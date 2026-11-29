package com.waylo.flightseatinventoryservice.supplier;

import com.waylo.flightseatinventoryservice.exception.BadRequestException;

import java.util.Locale;
import java.util.regex.Pattern;

/** Validated origin/destination of a flight search (FLIGHT-SUPPLIER-CONTRACT.md section 9). */
public record AirportPair(String from, String to) {

    private static final Pattern IATA = Pattern.compile("^[A-Z]{3}$");

    /** Trims and upper-cases (Locale.ROOT); 400 INVALID_AIRPORT unless both are 3 letters, 400 SAME_AIRPORT if equal. */
    public static AirportPair of(String rawFrom, String rawTo) {
        String from = normalise(rawFrom);
        String to = normalise(rawTo);
        if (!IATA.matcher(from).matches() || !IATA.matcher(to).matches()) {
            throw new BadRequestException("INVALID_AIRPORT", "from and to must be 3-letter IATA codes");
        }
        if (from.equals(to)) {
            throw new BadRequestException("SAME_AIRPORT", "from and to must differ");
        }
        return new AirportPair(from, to);
    }

    private static String normalise(String raw) {
        return raw == null ? "" : raw.trim().toUpperCase(Locale.ROOT);
    }
}
