package com.waylo.packagebookingservice.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.UUID;

/** Supplier-facing view of an order item. Deliberately carries no customer, payment or other-item data. */
public record PartnerOrderItemResponse(
        UUID orderItemId,
        UUID orderId,
        String orderStatus,
        Instant orderCreatedAt,
        String description,
        BigDecimal amount,
        String currency,
        UUID fulfillmentRef,
        LocalDateTime pickupAt,
        LocalDateTime returnAt,
        String vertical,
        java.time.LocalDate checkIn,
        java.time.LocalDate checkOut,
        String passengerFirstName,
        String passengerLastName,
        String voucherStatus,
        String cancelOutcome,
        BigDecimal refundAmount,
        Instant checkedOutAt,
        Long stayVersion,
        Integer adults,
        Integer childrenCount,
        /** D118: the ready-made package the order was bought through, null for a normal purchase. */
        UUID curatedPackageId,
        /** Current title of that package (null when the order has none). */
        String curatedPackageTitle
) {}
