package com.waylo.packagebookingservice.dto;

import com.waylo.packagebookingservice.domain.OrderStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record OrderResponse(
        UUID id,
        UUID customerId,
        OrderStatus status,
        String currency,
        UUID quoteId,
        BigDecimal totalAmount,
        String notes,
        Long version,
        List<OrderItemResponse> items,
        Instant createdAt,
        Instant updatedAt,
        Instant holdExpiresAt,
        /** true when the caller sees this order as a split participant, not as its owner. */
        boolean shared,
        /** Owner's display name for shared orders (crm), null otherwise. */
        String ownerDisplayName,
        /** true when an OrderSplit exists for this order (any status): clients load GET /api/orders/{id}/split only then. */
        boolean split,
        /** D118 (CURATED-PACKAGES-CONTRACT.md 4.4): the curated package of the order, null when absent. */
        UUID curatedPackageId
) {
    public OrderResponse(UUID id, UUID customerId, OrderStatus status, String currency, UUID quoteId, BigDecimal totalAmount,
                         String notes, Long version, List<OrderItemResponse> items, Instant createdAt, Instant updatedAt,
                         Instant holdExpiresAt) {
        this(id, customerId, status, currency, quoteId, totalAmount, notes, version, items, createdAt, updatedAt, holdExpiresAt,
                false, null, false, null);
    }

    public OrderResponse(UUID id, UUID customerId, OrderStatus status, String currency, UUID quoteId, BigDecimal totalAmount,
                         String notes, Long version, List<OrderItemResponse> items, Instant createdAt, Instant updatedAt,
                         Instant holdExpiresAt, boolean shared, String ownerDisplayName, boolean split) {
        this(id, customerId, status, currency, quoteId, totalAmount, notes, version, items, createdAt, updatedAt, holdExpiresAt,
                shared, ownerDisplayName, split, null);
    }

    public OrderResponse asShared(String ownerName) {
        return new OrderResponse(id, customerId, status, currency, quoteId, totalAmount, notes, version, items, createdAt,
                updatedAt, holdExpiresAt, true, ownerName, split, curatedPackageId);
    }

    public OrderResponse withSplit(boolean hasSplit) {
        return new OrderResponse(id, customerId, status, currency, quoteId, totalAmount, notes, version, items, createdAt,
                updatedAt, holdExpiresAt, shared, ownerDisplayName, hasSplit, curatedPackageId);
    }
}
