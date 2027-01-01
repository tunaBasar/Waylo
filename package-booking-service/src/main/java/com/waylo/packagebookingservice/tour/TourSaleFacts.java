package com.waylo.packagebookingservice.tour;

import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;

/**
 * TOUR-TRUST-CONTRACT 1 and 3 (D135): what the buyer of a tour was shown at the sale, written into
 * order_items.tour_sale_json once at the hold and read by the order page and the booking document. Fields are left out
 * when empty, so old and new readers show only what is there.
 */
public final class TourSaleFacts {

    static final DateTimeFormatter ISO = DateTimeFormatter.ISO_LOCAL_DATE;

    private TourSaleFacts() { }

    /** Only the insurance (kept for callers without a hold). */
    public static String json(TourDtos.Insurance insurance) {
        return json(null, null, null, List.of(), insurance);
    }

    /**
     * {insurance, priceLines: [{kind ADULT|CHILD|SINGLE_ROOM, quantity, unit, amount}], singleRoomGuests, hotel, vehicle,
     * meals: {breakfast, lunch, dinner} (days ticked in the plan), meetingPoint, roommateRule, tripPhone, complaintContact}.
     * The price lines are written only when they add up to the hold's total, so they can never contradict it.
     */
    static String json(Tour t, TourDeparture d, TourHold h, List<Map<String, Object>> passengers, TourDtos.Insurance insurance) {
        ObjectNode root = TourService.JSON.createObjectNode();
        if (insurance != null) {
            ObjectNode i = root.putObject("insurance");
            i.put("insurer", insurance.insurer());
            i.put("policyNumber", insurance.policyNumber());
            i.put("validFrom", insurance.validFrom().format(ISO));
            i.put("validUntil", insurance.validUntil().format(ISO));
        }
        if (t != null && d != null && h != null) {
            BigDecimal adult = d.priceAdult != null ? d.priceAdult : t.priceAdult;
            BigDecimal child = d.priceChild != null ? d.priceChild : t.priceChild;
            ArrayNode lines = TourService.JSON.createArrayNode();
            BigDecimal sum = BigDecimal.ZERO;
            sum = sum.add(line(lines, "ADULT", h.adults, adult));
            sum = sum.add(line(lines, "CHILD", h.children, child));
            sum = sum.add(line(lines, "SINGLE_ROOM", h.singleRooms, t.singleSupplement));
            if (h.totalAmount != null && sum.compareTo(h.totalAmount) == 0) root.set("priceLines", lines);
            ArrayNode single = TourService.JSON.createArrayNode();
            for (Map<String, Object> p : passengers) if (Boolean.TRUE.equals(p.get("singleRoom"))) single.add(String.valueOf(p.get("name")));
            if (!single.isEmpty()) root.set("singleRoomGuests", single);
            put(root, "hotel", t.hotel);
            put(root, "vehicle", t.vehicle);
            int b = 0, l = 0, n = 0;
            boolean any = false;
            for (TourDtos.PlanDay day : TourService.plan(t.planJson)) {
                if (day.breakfast() != null || day.lunch() != null || day.dinner() != null) any = true;
                if (Boolean.TRUE.equals(day.breakfast())) b++;
                if (Boolean.TRUE.equals(day.lunch())) l++;
                if (Boolean.TRUE.equals(day.dinner())) n++;
            }
            if (any) root.putObject("meals").put("breakfast", b).put("lunch", l).put("dinner", n);
            put(root, "meetingPoint", t.meetingPoint);
            put(root, "roommateRule", t.roommateRule);
            put(root, "tripPhone", t.tripPhone);
            put(root, "complaintContact", t.complaintContact);
        }
        return root.isEmpty() ? null : TourService.JSON.writeValueAsString(root);
    }

    private static BigDecimal line(ArrayNode lines, String kind, int quantity, BigDecimal unit) {
        if (quantity <= 0 || unit == null) return BigDecimal.ZERO;
        BigDecimal amount = unit.multiply(BigDecimal.valueOf(quantity)).setScale(2, RoundingMode.HALF_EVEN);
        lines.addObject().put("kind", kind).put("quantity", quantity).put("unit", unit).put("amount", amount);
        return amount;
    }

    private static void put(ObjectNode o, String key, String value) {
        if (value != null && !value.isBlank()) o.put(key, value);
    }
}
