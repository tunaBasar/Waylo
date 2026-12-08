package com.waylo.packagebookingservice.dto;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/** Payment-service view of an order. Amounts are authoritative: payment never trusts client amounts. */
public record InternalOrderResponse(UUID id, UUID customerId, String status, String currency, BigDecimal totalAmount,
                                    List<Item> items, List<UUID> refundItemIds, boolean split) {
    public InternalOrderResponse(UUID id, UUID customerId, String status, String currency, BigDecimal totalAmount,
                                 List<Item> items, List<UUID> refundItemIds) {
        this(id, customerId, status, currency, totalAmount, items, refundItemIds, false);
    }

    /** amount = net (unit amount x quantity, what the customer pays). grossAmount = supplier price, commission base.
     *  serviceFee: FLIGHT-AGENT section 1, platform revenue on top of amount (null for other verticals). */
    public record Item(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                       BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy, BigDecimal serviceFee,
                       UUID openTicketSourceOrderId, BigDecimal openTicketAmount) {
        public Item(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                    BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy, BigDecimal serviceFee) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, grossAmount, discountAmount, discountFundedBy,
                    serviceFee, null, null);
        }
        public Item(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                    BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, grossAmount, discountAmount, discountFundedBy, null);
        }
    }
}
