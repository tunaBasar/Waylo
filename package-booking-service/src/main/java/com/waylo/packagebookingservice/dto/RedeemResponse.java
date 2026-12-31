package com.waylo.packagebookingservice.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * amountReleased is the supplier share (gross minus commission) paid out by payment-service; null for a CAR pickup, whose
 * money stays held until the return is recorded (DECISIONS-3112 1.1). notice is the text the scan screen shows then.
 */
public record RedeemResponse(UUID voucherId, UUID orderItemId, String description, BigDecimal amountReleased,
                             String currency, Instant redeemedAt,
                             String guestFirstName, String guestLastName, Integer adults, Integer childrenCount,
                             String notice, UUID rentalId) {
    /** Answer of a scan that is not a CAR pickup. */
    public RedeemResponse(UUID voucherId, UUID orderItemId, String description, BigDecimal amountReleased, String currency,
                          Instant redeemedAt, String guestFirstName, String guestLastName, Integer adults, Integer childrenCount,
                          String notice) {
        this(voucherId, orderItemId, description, amountReleased, currency, redeemedAt, guestFirstName, guestLastName, adults,
                childrenCount, notice, null);
    }
}
