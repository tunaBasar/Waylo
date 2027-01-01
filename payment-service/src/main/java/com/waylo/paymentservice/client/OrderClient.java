package com.waylo.paymentservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/** Internal package-booking-service order API. Signed X-Service-Token is added globally (service-auth-common). */
@FeignClient(name = "package-booking-service", contextId = "orderClient", path = "/internal/orders",
        configuration = OrderFeignConfig.class)
public interface OrderClient {

    @GetMapping("/{orderId}")
    Envelope<OrderDto> getOrder(@PathVariable("orderId") UUID orderId);

    /** Idempotent. Package-booking confirms the hotel hold(s) and sets the order CONFIRMED. */
    @PostMapping("/{orderId}/paid")
    Envelope<OrderDto> markPaid(@PathVariable("orderId") UUID orderId);

    /**
     * Split bill (SPLIT-BILL-CONTRACT.md section 2): one share was captured. Idempotent. When every share is PAID package-booking
     * runs the normal order paid path; refundItemIds (if present in the response) are items whose hold confirm failed.
     */
    @PostMapping("/{orderId}/split/shares/{shareId}/paid")
    Envelope<OrderDto> markSharePaid(@PathVariable("orderId") UUID orderId, @PathVariable("shareId") UUID shareId,
                                     @RequestBody SharePaidRequest body);

    record SharePaidRequest(UUID intentId, UUID payerId) {}

    /** DECISIONS-3112 6.4: whether the payer accepted the order documents and whether package-booking requires it. */
    @GetMapping("/{orderId}/legal-acceptance")
    Envelope<LegalAcceptanceDto> legalAcceptance(@PathVariable("orderId") UUID orderId,
                                                 @org.springframework.web.bind.annotation.RequestParam("userId") UUID userId);

    record LegalAcceptanceDto(boolean accepted, boolean required) {}

    /** D150 (HOTEL-EARNINGS-0150.md): the hotel of each item (at most 1000 ids). Unknown ids are left out. */
    @PostMapping("/item-hotels")
    Envelope<List<ItemHotelDto>> itemHotels(@RequestBody ItemIdsRequest body);

    record ItemIdsRequest(List<UUID> itemIds) {}

    /** nights: room nights (nights x rooms) of a hotel item, null for other verticals. */
    record ItemHotelDto(UUID orderItemId, UUID supplierOrganizationId, UUID hotelId, String hotelName, Integer nights) {}

    record Envelope<T>(boolean success, T data, String message) {}

    record OrderDto(UUID id, UUID customerId, String status, String currency, BigDecimal totalAmount,
                    List<OrderItemDto> items, List<UUID> refundItemIds, Boolean split) {
        public OrderDto(UUID id, UUID customerId, String status, String currency, BigDecimal totalAmount, List<OrderItemDto> items) {
            this(id, customerId, status, currency, totalAmount, items, List.of(), null);
        }

        public OrderDto(UUID id, UUID customerId, String status, String currency, BigDecimal totalAmount,
                        List<OrderItemDto> items, List<UUID> refundItemIds) {
            this(id, customerId, status, currency, totalAmount, items, refundItemIds, null);
        }

        /** package-booking InternalOrderResponse.split: true while the order has a split (SPLIT-BILL-CONTRACT.md section 2). */
        public boolean isSplit() { return Boolean.TRUE.equals(split); }
    }

    /**
     * amount is the item subtotal = net, what the customer pays. grossAmount is the supplier price (commission base). vertical is
     * the package-booking vertical name. serviceFee: FLIGHT-AGENT-CONTRACT.md section 1, platform revenue on top of amount, never
     * escrowed (null/0 for other verticals and older orders).
     */
    record OrderItemDto(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                        BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy, BigDecimal serviceFee,
                        UUID openTicketSourceOrderId, BigDecimal openTicketAmount, String supplier, Boolean ticketingPending,
                        BigDecimal withholdingBase, BigDecimal seatRefundAmount) {
        /** seatRefundAmount: TRY hold price of Duffel seats refused at ticketing (SEAT-MAP-CONTRACT.md 6.3), null when none. */
        public OrderItemDto(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                            BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy, BigDecimal serviceFee,
                            UUID openTicketSourceOrderId, BigDecimal openTicketAmount, String supplier, Boolean ticketingPending,
                            BigDecimal withholdingBase) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, grossAmount, discountAmount, discountFundedBy,
                    serviceFee, openTicketSourceOrderId, openTicketAmount, supplier, ticketingPending, withholdingBase, null);
        }
        /** withholdingBase: e-ticaret stopajı base from package-booking (IYZICO-CONTRACT.md 9.1), null for FLIGHT. */
        public OrderItemDto(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                            BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy, BigDecimal serviceFee,
                            UUID openTicketSourceOrderId, BigDecimal openTicketAmount, String supplier, Boolean ticketingPending) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, grossAmount, discountAmount, discountFundedBy,
                    serviceFee, openTicketSourceOrderId, openTicketAmount, supplier, ticketingPending, null);
        }
        /** ticketingPending: a DUFFEL ticket whose outcome is still unknown; its escrow stays HELD (fox 08.12). */
        public OrderItemDto(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                            BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy, BigDecimal serviceFee,
                            UUID openTicketSourceOrderId, BigDecimal openTicketAmount, String supplier) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, grossAmount, discountAmount, discountFundedBy,
                    serviceFee, openTicketSourceOrderId, openTicketAmount, supplier, null);
        }

        public boolean isTicketingPending() { return Boolean.TRUE.equals(ticketingPending); }

        /** supplier: flight supplier code (INTERNAL, DUFFEL), null for other verticals (DUFFEL-ADAPTER-CONTRACT.md 4). */
        public OrderItemDto(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                            BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy, BigDecimal serviceFee,
                            UUID openTicketSourceOrderId, BigDecimal openTicketAmount) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, grossAmount, discountAmount, discountFundedBy,
                    serviceFee, openTicketSourceOrderId, openTicketAmount, null, null);
        }
        public OrderItemDto(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                            BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy, BigDecimal serviceFee) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, grossAmount, discountAmount, discountFundedBy,
                    serviceFee, null, null);
        }
        public OrderItemDto(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency,
                            BigDecimal grossAmount, BigDecimal discountAmount, String discountFundedBy) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, grossAmount, discountAmount, discountFundedBy, null);
        }

        /** No discount: gross = amount. */
        public OrderItemDto(UUID orderItemId, String vertical, UUID supplierOrganizationId, BigDecimal amount, String currency) {
            this(orderItemId, vertical, supplierOrganizationId, amount, currency, amount, BigDecimal.ZERO, null, null);
        }

        public BigDecimal effectiveGross() { return grossAmount != null ? grossAmount : amount; }
        public BigDecimal effectiveDiscount() { return discountAmount != null ? discountAmount : BigDecimal.ZERO; }
        public BigDecimal effectiveServiceFee() { return serviceFee != null ? serviceFee : BigDecimal.ZERO; }
    }
}
