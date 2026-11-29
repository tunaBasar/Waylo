package com.waylo.flightseatinventoryservice.supplier;

import com.waylo.flightseatinventoryservice.exception.BadRequestException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.Locale;

import static org.junit.jupiter.api.Assertions.*;

class AirportPairTest {

    final Locale original = Locale.getDefault();

    @AfterEach
    void restoreLocale() {
        Locale.setDefault(original);
    }

    @Test
    void trimsAndUpperCases() {
        assertEquals(new AirportPair("IST", "AYT"), AirportPair.of(" ist ", "ayt"));
    }

    @Test
    void turkishDefaultLocaleDoesNotTurnIstIntoDottedI() {
        Locale.setDefault(new Locale("tr", "TR"));
        assertEquals(new AirportPair("IST", "AYT"), AirportPair.of("ist", "ayt"));
    }

    @Test
    void malformedCodesAreInvalidAirport() {
        for (String bad : new String[]{null, "", "  ", "XX", "ISTA", "I'T", "1ST"}) {
            assertEquals("INVALID_AIRPORT", assertThrows(BadRequestException.class, () -> AirportPair.of(bad, "AYT")).getCode(), bad);
            assertEquals("INVALID_AIRPORT", assertThrows(BadRequestException.class, () -> AirportPair.of("IST", bad)).getCode(), bad);
        }
    }

    @Test
    void sameAirportAfterNormalising() {
        assertEquals("SAME_AIRPORT", assertThrows(BadRequestException.class, () -> AirportPair.of(" ist ", "IST")).getCode());
    }
}
