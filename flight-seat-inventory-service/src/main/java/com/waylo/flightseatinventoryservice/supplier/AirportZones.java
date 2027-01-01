package com.waylo.flightseatinventoryservice.supplier;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * i6 (hog 01.01): the time zone of an airport. A supplier's own zone wins (Duffel's time_zone) and is remembered here;
 * Turkish airports are Europe/Istanbul (all year UTC+3). An airport with no known zone has none: its offer is refused,
 * never shown in UTC.
 */
public final class AirportZones {

    private static final String ISTANBUL = "Europe/Istanbul";
    private static final java.util.Set<String> TURKISH = java.util.Set.of(
            "IST", "SAW", "ESB", "ADB", "AYT", "BJV", "DLM", "GZP", "TZX", "ADA", "GZT", "ASR", "VAN", "ERZ", "KYA", "DIY",
            "SZF", "NAV", "EZS", "MLX", "BAL", "CKZ", "EDO", "ERC", "HTY", "KSY", "MQM", "MSR", "NOP", "ONQ", "SFQ", "TEQ",
            "USQ", "VAS", "YEI", "AJI", "BGG", "BZI", "DNZ", "GNY", "IGD", "ISE", "KCM", "KFS", "OGU", "RZV", "TJK", "YKO",
            "COV", "KZR", "AOE", "BDM", "NKT", "SXZ", "CII");
    private static final Map<String, String> LEARNED = new ConcurrentHashMap<>();
    private static final DateTimeFormatter LOCAL = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss");

    private AirportZones() {}

    /** A zone the supplier named for this airport (Duffel's origin/destination time_zone). */
    public static void learn(String iata, String zone) {
        if (iata == null || zone == null || zone.isBlank()) return;
        try {
            ZoneId.of(zone);
            LEARNED.put(iata.toUpperCase(java.util.Locale.ROOT), zone);
        } catch (RuntimeException ignored) {
            // an unknown zone id is not stored
        }
    }

    /** The airport's zone id, or null when unknown. */
    public static String zoneOf(String iata) {
        if (iata == null) return null;
        String code = iata.toUpperCase(java.util.Locale.ROOT);
        String learned = LEARNED.get(code);
        if (learned != null) return learned;
        return TURKISH.contains(code) ? ISTANBUL : null;
    }

    /** "2027-02-06T00:55:00" at the airport, or null when the instant or the zone is missing. */
    public static String local(Instant at, String zone) {
        if (at == null || zone == null) return null;
        return LOCAL.format(at.atZone(ZoneId.of(zone)).toLocalDateTime());
    }
}
