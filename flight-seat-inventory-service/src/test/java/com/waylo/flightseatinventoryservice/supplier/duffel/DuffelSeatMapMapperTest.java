package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatCabin;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatElement;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatMap;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatMapSegment;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatRow;
import com.waylo.flightseatinventoryservice.supplier.fx.TcmbFxService;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** Duffel seat maps to our seat map (SEAT-MAP-CONTRACT.md 6.1, 6.2) with a recorded test-mode map of two segments. */
class DuffelSeatMapMapperTest {

    static final TcmbFxService.Rate USD = new TcmbFxService.Rate("USD", new BigDecimal("51.046800"), LocalDate.of(2026, 12, 8));

    static JsonNode data(String fixture) {
        return DuffelClient.MAPPER.readTree(FakeDuffelTransport.fixture(fixture)).path("data");
    }

    SeatMap map() {
        return DuffelSeatMapMapper.toSeatMap("DFL.x", data("seat_maps.json"), data("offer_seats.json"), USD, BigDecimal.ZERO);
    }

    static SeatElement seat(SeatCabin cabin, String designator) {
        for (SeatRow r : cabin.rows()) {
            for (List<SeatElement> s : r.sections()) {
                for (SeatElement e : s) if (designator.equals(e.designator())) return e;
            }
        }
        throw new AssertionError("no seat " + designator);
    }

    @Test
    void segmentsAreOrderedBySegmentIdNotByResponseOrder() {
        SeatMap m = map();
        assertEquals("TRY", m.currency());
        assertEquals(2, m.segments().size());
        SeatMapSegment first = m.segments().get(0);
        assertEquals(0, first.segmentIndex());
        assertEquals("ZZ1234", first.flightNumber());
        assertEquals("IST", first.departureAirport());
        assertEquals("AMS", first.arrivalAirport());
        assertEquals("ZZ88", m.segments().get(1).flightNumber());
    }

    @Test
    void cabinRowsExitRowsAndWings() {
        SeatCabin c = map().segments().get(0).cabins().get(0);
        assertEquals("ECONOMY", c.cabinClass());
        assertEquals(0, c.deck());
        assertEquals(1, c.aisles());
        assertEquals(12, c.wingFirstRow());
        assertEquals(14, c.wingLastRow());
        assertNull(c.rows().get(0).number(), "a row of facilities has no number");
        assertFalse(c.rows().get(0).exitRow());
        assertEquals(12, c.rows().get(1).number());
        assertTrue(c.rows().get(1).exitRow());
        // exit_row is not a cell: section 1 of row 12 has 12A and 12B only
        assertEquals(2, c.rows().get(1).sections().get(0).size());
        assertNull(map().segments().get(1).cabins().get(0).wingFirstRow(), "no wings from Duffel");
    }

    @Test
    void facilitiesAndUnknownTypes() {
        SeatCabin c = map().segments().get(0).cabins().get(0);
        List<List<SeatElement>> row0 = c.rows().get(0).sections();
        assertEquals(List.of("LAVATORY", "GALLEY"), row0.get(0).stream().map(SeatElement::type).toList());
        assertEquals(List.of("CLOSET", "STAIRS"), row0.get(1).stream().map(SeatElement::type).toList());
        List<List<SeatElement>> row14 = c.rows().get(2).sections();
        assertEquals("BASSINET", row14.get(0).get(0).type());
        assertEquals("EMPTY", row14.get(1).get(0).type());
        assertEquals("EMPTY", row14.get(1).get(2).type(), "unknown Duffel type jump_seat becomes EMPTY");
    }

    @Test
    void pricesFreeAndUnavailableSeats() {
        SeatCabin c = map().segments().get(0).cabins().get(0);
        SeatElement paid = seat(c, "12A");
        assertTrue(paid.available());
        assertEquals(new BigDecimal("1276.17"), paid.price()); // 25.00 x 51.0468, same toTry as the fare
        assertEquals("Extra legroom", paid.name());
        assertEquals(List.of("No infants in exit rows"), paid.disclosures());
        SeatElement free = seat(c, "12B");
        assertTrue(free.available());
        assertEquals(0, free.price().compareTo(BigDecimal.ZERO));
        SeatElement noService = seat(c, "12C");
        assertFalse(noService.available());
        assertNull(noService.price());
        SeatElement otherPassenger = seat(c, "12D");
        assertFalse(otherPassenger.available(), "a service of another passenger does not make the seat selectable");
        assertEquals(new BigDecimal("450.24"), seat(c, "14C").price()); // 8.82 x 51.0468 = 450.2328, rounded UP
    }

    @Test
    void jsonOfFacilityHasTypeOnlyAndSeatHasAllFields() {
        String json = DuffelClient.MAPPER.writeValueAsString(map());
        assertTrue(json.contains("{\"type\":\"LAVATORY\"}"));
        assertTrue(json.contains("\"designator\":\"12C\",\"available\":false,\"price\":null"));
    }

    @Test
    void emptyDuffelDataGivesNoSegments() {
        assertTrue(DuffelSeatMapMapper.toSeatMap("DFL.x", DuffelClient.MAPPER.readTree("[]"), data("offer_seats.json"),
                USD, BigDecimal.ZERO).segments().isEmpty());
    }

    @Test
    void findReturnsThePassengersServiceOnly() {
        var s = DuffelSeatMapMapper.find(data("seat_maps.json"), data("offer_seats.json"), 0, "12A").orElseThrow();
        assertEquals("ase_0000SEATS12A0000000001", s.serviceId());
        assertEquals("seg_0000SEATS000000000001", s.segmentId());
        assertEquals(new BigDecimal("25.00"), s.supplierAmount());
        assertTrue(DuffelSeatMapMapper.find(data("seat_maps.json"), data("offer_seats.json"), 0, "12D").isEmpty());
        assertTrue(DuffelSeatMapMapper.find(data("seat_maps.json"), data("offer_seats.json"), 1, "12A").isEmpty());
        assertEquals("ase_0000SEATS3C00000000001",
                DuffelSeatMapMapper.find(data("seat_maps.json"), data("offer_seats.json"), 1, "3C").orElseThrow().serviceId());
    }

    /** PERSONA-FIXES-CONTRACT 7.4: each seat says for which passengers it is sold and at which price. */
    @Test
    void familyMap_eachSeatListsItsPassengers_theChildHasNoExitRowService() {
        SeatMap m = DuffelSeatMapMapper.toSeatMap("DFL.x", data("seat_maps_family.json"), data("offer_family.json"), USD, BigDecimal.ZERO);
        SeatCabin c = m.segments().get(0).cabins().get(0);
        assertTrue(c.rows().get(0).exitRow());
        SeatElement exit = seat(c, "37A");
        assertEquals(List.of(0), exit.passengers().stream().map(p -> p.passengerIndex()).toList(), "adult only");
        assertTrue(exit.available(), "old fields stay the first passenger's");
        SeatElement both = seat(c, "38A");
        assertEquals(List.of(0, 1), both.passengers().stream().map(p -> p.passengerIndex()).toList());
        assertEquals(0, TcmbFxService.toTry(new BigDecimal("10.00"), USD.rate(), BigDecimal.ZERO).compareTo(both.passengers().get(0).price()));
        assertEquals(0, TcmbFxService.toTry(new BigDecimal("8.00"), USD.rate(), BigDecimal.ZERO).compareTo(both.passengers().get(1).price()), "the child's own price");
        SeatElement childOnly = seat(c, "38C");
        assertFalse(childOnly.available(), "the adult has no service here");
        assertEquals(List.of(1), childOnly.passengers().stream().map(p -> p.passengerIndex()).toList());
        assertTrue(childOnly.json().containsKey("passengers"));
    }
}
