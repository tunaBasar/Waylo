package com.waylo.packagebookingservice.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** GET /api/admin/orders row (PACKAGE-ORDER-CONTRACT.md section 7). */
public record AdminOrderResponse(UUID id, UUID customerId, String status, String paymentState, String currency,
                                 BigDecimal totalAmount, Instant createdAt, List<Item> items) {
    public record Item(UUID id, String vertical, String description, BigDecimal netAmount, String promoCode,
                       String cancelOutcome, BigDecimal refundAmount, String flightNumber, String seatNumber,
                       String passengerFirstName, String passengerLastName, String identityType,
                       String identityNumber, String nationality, UUID supplierOrganizationId,
                       /** COMPANY-CANCEL-HELP-CONTRACT (D139, V51): who cancelled and when, for the support case view. */
                       String cancelledBy, String cancelReason, Instant cancelledAt) {
        public Item(UUID id, String vertical, String description, BigDecimal netAmount, String promoCode,
                    String cancelOutcome, BigDecimal refundAmount, String flightNumber, String seatNumber,
                    String passengerFirstName, String passengerLastName, String identityType,
                    String identityNumber, String nationality, UUID supplierOrganizationId) {
            this(id, vertical, description, netAmount, promoCode, cancelOutcome, refundAmount, flightNumber, seatNumber,
                    passengerFirstName, passengerLastName, identityType, identityNumber, nationality, supplierOrganizationId,
                    null, null, null);
        }
    }

    public record Page(List<AdminOrderResponse> items, int page, int size, long total) {}
}
