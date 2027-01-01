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
                       UUID openTicketSourceOrderId, BigDecimal openTicketAmount, String supplier, boolean ticketingPending,
                       BigDecimal withholdingBase, BigDecimal seatRefundAmount, UUID hotelId) {
        /** D148: hotelId is the hotel of a HOTEL item (crm files a support case under it); null for the other verticals. */
        public Item(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                    BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy, BigDecimal serviceFee,
                    UUID openTicketSourceOrderId, BigDecimal openTicketAmount, String supplier, boolean ticketingPending,
                    BigDecimal withholdingBase, BigDecimal seatRefundAmount) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, grossAmount, discountAmount, discountFundedBy,
                    serviceFee, openTicketSourceOrderId, openTicketAmount, supplier, ticketingPending, withholdingBase,
                    seatRefundAmount, null);
        }

        /** seatRefundAmount: TRY hold price of Duffel seats refused at ticketing (SEAT-MAP-CONTRACT.md 6.3), null when none. */
        public Item(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                    BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy, BigDecimal serviceFee,
                    UUID openTicketSourceOrderId, BigDecimal openTicketAmount, String supplier, boolean ticketingPending,
                    BigDecimal withholdingBase) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, grossAmount, discountAmount, discountFundedBy,
                    serviceFee, openTicketSourceOrderId, openTicketAmount, supplier, ticketingPending, withholdingBase, null);
        }
        /** withholdingBase: e-ticaret stopajı base (IYZICO-CONTRACT.md 9.1), HOTEL/CAR/BUS only, null for FLIGHT. */
        public Item(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                    BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy, BigDecimal serviceFee,
                    UUID openTicketSourceOrderId, BigDecimal openTicketAmount, String supplier, boolean ticketingPending) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, grossAmount, discountAmount, discountFundedBy,
                    serviceFee, openTicketSourceOrderId, openTicketAmount, supplier, ticketingPending, null);
        }
        /** ticketingPending: a DUFFEL ticket whose outcome is still unknown; payment keeps its escrow HELD (fox 08.12). */
        public Item(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                    BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy, BigDecimal serviceFee,
                    UUID openTicketSourceOrderId, BigDecimal openTicketAmount, String supplier) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, grossAmount, discountAmount, discountFundedBy,
                    serviceFee, openTicketSourceOrderId, openTicketAmount, supplier, false);
        }
        /** supplier: flight supplier code (INTERNAL, DUFFEL), null for other verticals (DUFFEL-ADAPTER-CONTRACT.md 4). */
        public Item(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                    BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy, BigDecimal serviceFee,
                    UUID openTicketSourceOrderId, BigDecimal openTicketAmount) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, grossAmount, discountAmount, discountFundedBy,
                    serviceFee, openTicketSourceOrderId, openTicketAmount, null);
        }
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
