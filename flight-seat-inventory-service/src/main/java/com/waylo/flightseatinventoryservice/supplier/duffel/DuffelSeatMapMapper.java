package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.Segment;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatCabin;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatElement;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatMap;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatMapSegment;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatRow;
import com.waylo.flightseatinventoryservice.supplier.fx.TcmbFxService;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Duffel seat maps (GET /air/seat_maps) to our seat map (SEAT-MAP-CONTRACT.md 6.1, 6.2). A seat is available only when
 * its available_services has an entry for the offer's passenger (passengers[0].id); its price is the service
 * total_amount converted like the fare (TcmbFxService.toTry, same rate and buffer).
 */
public final class DuffelSeatMapMapper {

    static final Set<String> CELL_TYPES = Set.of("seat", "empty", "bassinet", "lavatory", "galley", "closet", "stairs");

    private DuffelSeatMapMapper() {}

    /** The bookable seat service of one designator on one segment (supplier currency). */
    public record SeatService(int segmentIndex, String segmentId, String flightNumber, String designator,
                              String serviceId, BigDecimal supplierAmount, String currency) {}

    public static SeatMap toSeatMap(String offerId, JsonNode seatMaps, JsonNode offer, TcmbFxService.Rate rate,
                                    BigDecimal bufferPercent) {
        List<String> passengerIds = DuffelOfferMapper.passengerIds(offer);
        List<Segment> offerSegments = DuffelOfferMapper.segments(offer);
        List<SeatMapSegment> out = new ArrayList<>();
        List<JsonNode> maps = list(seatMaps);
        for (int i = 0; i < maps.size(); i++) {
            JsonNode map = maps.get(i);
            int index = segmentIndex(offer, map, i);
            if (index < 0 || index >= offerSegments.size()) continue;
            Segment seg = offerSegments.get(index);
            List<SeatCabin> cabins = new ArrayList<>();
            for (JsonNode cabin : map.path("cabins")) {
                cabins.add(cabin(cabin, passengerIds, rate, bufferPercent));
            }
            out.add(new SeatMapSegment(index, seg.flightNumber(), seg.departureAirport(), seg.arrivalAirport(), cabins));
        }
        out.sort(Comparator.comparingInt(SeatMapSegment::segmentIndex));
        return new SeatMap(offerId, "TRY", out);
    }

    /** The passenger's service for this seat, empty when the seat is missing or not available to the passenger. */
    public static Optional<SeatService> find(JsonNode seatMaps, JsonNode offer, int segmentIndex, String designator) {
        return find(seatMaps, offer, segmentIndex, designator, passengerId(offer));
    }

    /** The given Duffel passenger's service for this seat (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3: seats per passenger). */
    public static Optional<SeatService> find(JsonNode seatMaps, JsonNode offer, int segmentIndex, String designator,
                                             String passengerId) {
        List<Segment> offerSegments = DuffelOfferMapper.segments(offer);
        if (segmentIndex < 0 || segmentIndex >= offerSegments.size() || designator == null) return Optional.empty();
        List<JsonNode> maps = list(seatMaps);
        for (int i = 0; i < maps.size(); i++) {
            JsonNode map = maps.get(i);
            if (segmentIndex(offer, map, i) != segmentIndex) continue;
            for (JsonNode cabin : map.path("cabins")) {
                for (JsonNode row : cabin.path("rows")) {
                    for (JsonNode section : row.path("sections")) {
                        for (JsonNode el : section.path("elements")) {
                            if (!"seat".equals(el.path("type").asString(""))) continue;
                            if (!designator.equalsIgnoreCase(el.path("designator").asString(""))) continue;
                            JsonNode service = service(el, passengerId);
                            if (service == null) return Optional.empty();
                            return Optional.of(new SeatService(segmentIndex, DuffelOfferMapper.text(map, "segment_id"),
                                    offerSegments.get(segmentIndex).flightNumber(), el.path("designator").asString(),
                                    service.path("id").asString(), new BigDecimal(service.path("total_amount").asString("0")),
                                    service.path("total_currency").asString(null)));
                        }
                    }
                }
            }
        }
        return Optional.empty();
    }

    /**
     * PERSONA-FIXES-CONTRACT 7.4: whether the seat sits in an exit row of the segment's map: a row with an exit_row
     * element, or the first seat row after a row of exit_row markers without seats (Duffel draws the door as its own
     * row, live 31.12); the same rule the map shows. False when the seat is not on the map.
     */
    public static boolean exitRow(JsonNode seatMaps, JsonNode offer, int segmentIndex, String designator) {
        if (designator == null) return false;
        List<JsonNode> maps = list(seatMaps);
        for (int i = 0; i < maps.size(); i++) {
            JsonNode map = maps.get(i);
            if (segmentIndex(offer, map, i) != segmentIndex) continue;
            for (JsonNode cabin : map.path("cabins")) {
                boolean carry = false;
                for (JsonNode row : cabin.path("rows")) {
                    boolean exit = false, here = false, seats = false;
                    for (JsonNode section : row.path("sections")) {
                        for (JsonNode el : section.path("elements")) {
                            String type = el.path("type").asString("").toLowerCase(Locale.ROOT);
                            if ("exit_row".equals(type)) exit = true;
                            else if ("seat".equals(type)) {
                                seats = true;
                                if (designator.equalsIgnoreCase(el.path("designator").asString(""))) here = true;
                            }
                        }
                    }
                    if (here) return exit || carry;
                    if (seats) carry = false;
                    else if (exit) carry = true;
                }
            }
        }
        return false;
    }

    private static SeatCabin cabin(JsonNode cabin, List<String> passengerIds, TcmbFxService.Rate rate, BigDecimal buffer) {
        List<SeatRow> rows = new ArrayList<>();
        boolean carry = false; // a row of exit_row markers without seats makes the next seat row the exit row
        for (JsonNode row : cabin.path("rows")) {
            boolean exit = false;
            String firstSeat = null;
            List<List<SeatElement>> sections = new ArrayList<>();
            for (JsonNode section : row.path("sections")) {
                List<SeatElement> cells = new ArrayList<>();
                for (JsonNode el : section.path("elements")) {
                    String type = el.path("type").asString("").toLowerCase(Locale.ROOT);
                    if ("exit_row".equals(type)) {
                        exit = true; // not a cell: marks the row
                        continue;
                    }
                    if (!"seat".equals(type)) {
                        cells.add(SeatElement.of(CELL_TYPES.contains(type) ? type.toUpperCase(Locale.ROOT) : "EMPTY"));
                        continue;
                    }
                    String designator = el.path("designator").asString(null);
                    if (firstSeat == null) firstSeat = designator;
                    JsonNode service = service(el, passengerIds.isEmpty() ? null : passengerIds.get(0));
                    BigDecimal price = null;
                    if (service != null && sameCurrency(service, rate)) {
                        price = TcmbFxService.toTry(new BigDecimal(service.path("total_amount").asString("0")),
                                rate.rate(), buffer);
                    }
                    List<String> disclosures = new ArrayList<>();
                    for (JsonNode d : el.path("disclosures")) disclosures.add(d.asString());
                    // PERSONA-FIXES-CONTRACT 7.4: every passenger the seat is sold to, at that passenger's price
                    List<com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatPassengerPrice> sold = new ArrayList<>();
                    for (int p = 0; p < passengerIds.size(); p++) {
                        JsonNode ps = service(el, passengerIds.get(p));
                        if (ps != null && sameCurrency(ps, rate)) {
                            sold.add(new com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatPassengerPrice(p,
                                    TcmbFxService.toTry(new BigDecimal(ps.path("total_amount").asString("0")), rate.rate(), buffer)));
                        }
                    }
                    cells.add(new SeatElement("SEAT", designator, price != null, price,
                            DuffelOfferMapper.text(el, "name"), List.copyOf(disclosures), List.copyOf(sold)));
                }
                sections.add(cells);
            }
            if (firstSeat != null) {
                exit = exit || carry;
                carry = false;
            } else if (exit) {
                carry = true;
            }
            rows.add(new SeatRow(rowNumber(firstSeat), exit, sections));
        }
        JsonNode wings = cabin.path("wings");
        Integer wingFirst = null;
        Integer wingLast = null;
        if (wings.isObject() && wings.path("first_row_index").isNumber() && wings.path("last_row_index").isNumber()) {
            wingFirst = rowAt(rows, wings.path("first_row_index").asInt());
            wingLast = rowAt(rows, wings.path("last_row_index").asInt());
        }
        String cabinClass = cabin.path("cabin_class").asString("economy").toUpperCase(Locale.ROOT);
        return new SeatCabin(cabinClass, cabin.path("deck").isNumber() ? cabin.path("deck").asInt() : 0,
                cabin.path("aisles").isNumber() ? cabin.path("aisles").asInt() : null, wingFirst, wingLast, rows);
    }

    private static boolean sameCurrency(JsonNode service, TcmbFxService.Rate rate) {
        String c = service.path("total_currency").asString(null);
        return c == null || rate.currency() == null || c.equalsIgnoreCase(rate.currency());
    }

    /** The available service for this passenger, or null (no service = not available). */
    static JsonNode service(JsonNode seat, String passengerId) {
        for (JsonNode s : seat.path("available_services")) {
            if (passengerId != null && passengerId.equals(s.path("passenger_id").asString(null))) return s;
        }
        return null;
    }

    static Integer rowNumber(String designator) {
        if (designator == null) return null;
        String digits = designator.replaceAll("[^0-9]", "");
        return digits.isEmpty() ? null : Integer.valueOf(digits);
    }

    private static Integer rowAt(List<SeatRow> rows, int index) {
        return index >= 0 && index < rows.size() ? rows.get(index).number() : null;
    }

    private static String passengerId(JsonNode offer) {
        return offer.path("passengers").path(0).path("id").asString(null);
    }

    /** Index of the seat map's segment in the offer (by segment id; the list position when the offer has no ids). */
    private static int segmentIndex(JsonNode offer, JsonNode map, int position) {
        Map<String, Integer> ids = new HashMap<>();
        int i = 0;
        for (JsonNode s : offer.path("slices").path(0).path("segments")) {
            String id = DuffelOfferMapper.text(s, "id");
            if (id != null) ids.put(id, i);
            i++;
        }
        String segmentId = DuffelOfferMapper.text(map, "segment_id");
        if (segmentId != null && ids.containsKey(segmentId)) return ids.get(segmentId);
        return ids.isEmpty() ? position : -1;
    }

    private static List<JsonNode> list(JsonNode seatMaps) {
        List<JsonNode> out = new ArrayList<>();
        if (seatMaps != null && seatMaps.isArray()) seatMaps.forEach(out::add);
        return out;
    }
}
