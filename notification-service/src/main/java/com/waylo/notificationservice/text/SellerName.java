package com.waylo.notificationservice.text;

/**
 * o3 (01.01.2027): one seller, two names. A hotel item is sold by the hotel the guest booked, run by the organization.
 * The mail says it the same way as the order screen, contract and document:
 * "Kaleiçi Yat Limanı Pansiyon (işletmeci: Kuşkonmaz Konukevleri)". Twin of frontend/src/lib/seller-name.ts.
 */
public final class SellerName {

    private SellerName() { }

    /** The hotel name of an order item description ("Hotel · Room · dates"), or null. */
    public static String hotelOf(String description) {
        if (description == null || description.isBlank()) return null;
        int at = description.indexOf(" · ");
        String head = (at < 0 ? description : description.substring(0, at)).trim();
        return head.isEmpty() ? null : head;
    }

    /** "Hotel (işletmeci: Company)"; only one of them when the other is missing or the same. */
    public static String of(String place, String operator, MailText t) {
        String p = place == null || place.isBlank() ? null : place.trim();
        String o = operator == null || operator.isBlank() ? null : operator.trim();
        if (p == null) return o;
        if (o == null || o.equalsIgnoreCase(p)) return p;
        return t.t("{place} (işletmeci: {operator})", "place", p, "operator", o);
    }
}
