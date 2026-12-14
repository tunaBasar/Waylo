package com.waylo.packagebookingservice.event;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/** Published once when an order becomes CONFIRMED (paid). Carries no voucher code or QR payload (bearer credentials). */
public class OrderPaidEvent extends BaseEvent {
    private UUID orderId;
    private UUID customerId;
    private String currency;
    private BigDecimal totalAmount;
    private List<Item> items;

    public OrderPaidEvent() { super("ORDER_PAID", "package-booking-service"); }

    public OrderPaidEvent(UUID orderId, UUID customerId, String currency, BigDecimal totalAmount, List<Item> items) {
        this();
        this.orderId = orderId;
        this.customerId = customerId;
        this.currency = currency;
        this.totalAmount = totalAmount;
        this.items = items;
    }

    /** startsAt/endsAt: ISO date or date-time text of the service (hotel stay, car pickup/return, flight departure), may be null.
     *  FLIGHT-AGENT: airline (carrier) and serviceFee of a flight item for the confirmation e-mail, null otherwise. */
    public record Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                       UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                       Boolean ticketingPending, String pnr, List<String> ticketNumbers, Boolean testMode,
                       BigDecimal seatRefundAmount) {
        /** seatRefundAmount: a ticketed DUFFEL item whose seat the airline refused, the amount refunded (SEAT-MAP 6.3). */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                    Boolean ticketingPending, String pnr, List<String> ticketNumbers, Boolean testMode) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee,
                    ticketingPending, pnr, ticketNumbers, testMode, null);
        }
        /** pnr/ticketNumbers/testMode: only a DUFFEL flight item (confirmation mail shows them), null otherwise. */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                    Boolean ticketingPending) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee,
                    ticketingPending, null, null, null);
        }
        /** ticketingPending: a DUFFEL ticket still being issued; the mail says a separate one follows (fox 08.12). */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee, null, null, null, null);
        }
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, null, null);
        }
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, null);
        }
    }

    /** Tax inside the paid price of an item (type KDV or KONAKLAMA_VERGISI), for the confirmation e-mail. */
    public record TaxLine(String type, BigDecimal amount) {
    }

    public UUID getOrderId() { return orderId; }
    public void setOrderId(UUID v) { this.orderId = v; }
    public UUID getCustomerId() { return customerId; }
    public void setCustomerId(UUID v) { this.customerId = v; }
    public String getCurrency() { return currency; }
    public void setCurrency(String v) { this.currency = v; }
    public BigDecimal getTotalAmount() { return totalAmount; }
    public void setTotalAmount(BigDecimal v) { this.totalAmount = v; }
    public List<Item> getItems() { return items; }
    public void setItems(List<Item> v) { this.items = v; }
}
