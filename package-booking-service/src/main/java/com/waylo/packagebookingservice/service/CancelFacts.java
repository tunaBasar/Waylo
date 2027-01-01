package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItem;

import java.time.Instant;

/**
 * COMPANY-CANCEL-HELP-CONTRACT.md (D139): who cancelled an item, why and when, written where the outcome is written. The order
 * page builds its "Şimdi ne yapabilirsiniz?" block from it, the support case view shows the time of the last change.
 */
public final class CancelFacts {

    public static final String CUSTOMER = "CUSTOMER";
    public static final String SELLER = "SELLER";
    public static final String WAYLO = "WAYLO";

    private CancelFacts() {}

    /** Records the cancel once (the first writer wins, a repeated call keeps the first time and reason). */
    public static void mark(OrderItem item, String by, String reason) {
        if (item == null || item.getCancelledBy() != null) return;
        item.setCancelledBy(by);
        String r = reason == null || reason.isBlank() ? null : reason.strip();
        item.setCancelReason(r != null && r.length() > 1000 ? r.substring(0, 1000) : r);
        item.setCancelledAt(Instant.now());
    }
}
