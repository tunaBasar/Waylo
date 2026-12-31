package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.PassengerTypes;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** PERSONA-FIXES-CONTRACT 7.4: exit rows only for passengers of 18 and older who do not carry a lap infant. */
class ExitRowRuleTest {

    private static final LocalDate DAY = LocalDate.of(2027, 1, 5);

    private static DuffelFlightSupplier.StoredPassenger pax(int index, String type, LocalDate born, Integer infantOf) {
        return new DuffelFlightSupplier.StoredPassenger(index, "pas_" + index, "Ali", "Yilmaz", "mr", "m", born,
                null, null, null, null, null, null, type, infantOf);
    }

    private static JsonNode json(String s) {
        return DuffelClient.MAPPER.readTree(s);
    }

    private static final String MAPS = "[{\"cabins\":[{\"rows\":["
            + "{\"sections\":[{\"elements\":[{\"type\":\"exit_row\"},{\"type\":\"seat\",\"designator\":\"37A\"}]}]},"
            + "{\"sections\":[{\"elements\":[{\"type\":\"seat\",\"designator\":\"38A\"}]}]}]}]}]";
    private static final String OFFER = "{\"slices\":[{\"segments\":[]}]}";

    @Test
    void seatInARowWithAnExitRowElementIsAnExitRowSeat() {
        assertTrue(DuffelSeatMapMapper.exitRow(json(MAPS), json(OFFER), 0, "37A"));
        assertTrue(DuffelSeatMapMapper.exitRow(json(MAPS), json(OFFER), 0, "37a"));
        assertFalse(DuffelSeatMapMapper.exitRow(json(MAPS), json(OFFER), 0, "38A"));
        assertFalse(DuffelSeatMapMapper.exitRow(json(MAPS), json(OFFER), 0, "99Z"));
        assertFalse(DuffelSeatMapMapper.exitRow(json(MAPS), json(OFFER), 0, null));
    }

    @Test
    void aRowOfExitMarkersWithoutSeats_makesTheNextSeatRowTheExitRow() {
        // live Duffel map 31.12: lavatory + exit_row markers in their own row, then row 37
        String maps = "[{\"cabins\":[{\"rows\":["
                + "{\"sections\":[{\"elements\":[{\"type\":\"seat\",\"designator\":\"35A\"}]}]},"
                + "{\"sections\":[{\"elements\":[{\"type\":\"exit_row\"},{\"type\":\"lavatory\"}]},{\"elements\":[{\"type\":\"exit_row\"}]}]},"
                + "{\"sections\":[{\"elements\":[{\"type\":\"seat\",\"designator\":\"37A\"}]}]},"
                + "{\"sections\":[{\"elements\":[{\"type\":\"seat\",\"designator\":\"38A\"}]}]}]}]}]";
        assertFalse(DuffelSeatMapMapper.exitRow(json(maps), json(OFFER), 0, "35A"));
        assertTrue(DuffelSeatMapMapper.exitRow(json(maps), json(OFFER), 0, "37A"));
        assertFalse(DuffelSeatMapMapper.exitRow(json(maps), json(OFFER), 0, "38A"));
    }

    @Test
    void adultOf18WithoutInfantMaySit() {
        var list = List.of(pax(0, PassengerTypes.ADULT, LocalDate.of(2000, 1, 1), null));
        assertFalse(DuffelFlightSupplier.exitRowBarred(list, 0, DAY));
        // one-type party: type null counts as adult, a missing birth date is not a reason
        assertFalse(DuffelFlightSupplier.exitRowBarred(List.of(pax(0, null, null, null)), 0, DAY));
        // turned 18 on the travel day
        assertFalse(DuffelFlightSupplier.exitRowBarred(List.of(pax(0, null, LocalDate.of(2009, 1, 5), null)), 0, DAY));
    }

    @Test
    void childTeenAdultAndInfantCarrierMayNot() {
        var list = List.of(
                pax(0, PassengerTypes.ADULT, LocalDate.of(1990, 3, 1), null),
                pax(1, PassengerTypes.ADULT, LocalDate.of(2009, 1, 6), null), // 17 on the travel day
                pax(2, PassengerTypes.CHILD, LocalDate.of(2017, 6, 1), null),
                pax(3, PassengerTypes.INFANT, LocalDate.of(2026, 3, 1), 0));
        assertTrue(DuffelFlightSupplier.exitRowBarred(list, 0, DAY), "carries the lap infant");
        assertTrue(DuffelFlightSupplier.exitRowBarred(list, 1, DAY), "younger than 18");
        assertTrue(DuffelFlightSupplier.exitRowBarred(list, 2, DAY), "child");
        assertTrue(DuffelFlightSupplier.exitRowBarred(list, 3, DAY), "infant");
        assertFalse(DuffelFlightSupplier.exitRowBarred(list, 7, DAY), "unknown passenger is not checked");
    }

    @Test
    void textIsTheContractText() {
        assertEquals("Acil çıkış sırası 18 yaşından küçükler ve kucağında bebek olan yolcular için seçilemez.",
                DuffelFlightSupplier.SEAT_EXIT_ROW_TEXT);
    }
}
