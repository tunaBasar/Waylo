package com.waylo.packagebookingservice.tour;

import tools.jackson.databind.node.ObjectNode;

import java.time.format.DateTimeFormatter;

/**
 * TOUR-TRUST-CONTRACT 1 and 3 (D135): what the buyer of a tour was shown at the sale, written into
 * order_items.tour_sale_json once at the hold and read by the order page and the booking document. Fields are left out
 * when empty, so old and new readers show only what is there.
 */
public final class TourSaleFacts {

    static final DateTimeFormatter ISO = DateTimeFormatter.ISO_LOCAL_DATE;

    private TourSaleFacts() { }

    /** {"insurance": {insurer, policyNumber, validFrom, validUntil}}; null when there is nothing to keep. */
    public static String json(TourDtos.Insurance insurance) {
        ObjectNode root = TourService.JSON.createObjectNode();
        if (insurance != null) {
            ObjectNode i = root.putObject("insurance");
            i.put("insurer", insurance.insurer());
            i.put("policyNumber", insurance.policyNumber());
            i.put("validFrom", insurance.validFrom().format(ISO));
            i.put("validUntil", insurance.validUntil().format(ISO));
        }
        return root.isEmpty() ? null : TourService.JSON.writeValueAsString(root);
    }
}
