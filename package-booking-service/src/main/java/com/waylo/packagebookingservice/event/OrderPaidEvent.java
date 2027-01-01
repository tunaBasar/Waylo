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
                       BigDecimal seatRefundAmount, List<Passenger> passengers, String cancelRuleText, String meetingPoint,
                       String specialRequest, String otherGuests, UUID hotelId) {
        /** D149: the hotel of a HOTEL item, so the mail can print the hotel's arrival facts; null otherwise. */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                    Boolean ticketingPending, String pnr, List<String> ticketNumbers, Boolean testMode,
                    BigDecimal seatRefundAmount, List<Passenger> passengers, String cancelRuleText, String meetingPoint,
                    String specialRequest, String otherGuests) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee,
                    ticketingPending, pnr, ticketNumbers, testMode, seatRefundAmount, passengers, cancelRuleText, meetingPoint,
                    specialRequest, otherGuests, null);
        }
        public Item withHotel(UUID hotel) {
            return new Item(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline,
                    serviceFee, ticketingPending, pnr, ticketNumbers, testMode, seatRefundAmount, passengers, cancelRuleText,
                    meetingPoint, specialRequest, otherGuests, hotel);
        }
        /** SPECIAL-REQUESTS-CONTRACT.md 3: the customer's request and further guest names ("Ada Yılmaz, Can Yılmaz"), else null. */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                    Boolean ticketingPending, String pnr, List<String> ticketNumbers, Boolean testMode,
                    BigDecimal seatRefundAmount, List<Passenger> passengers, String cancelRuleText, String meetingPoint) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee,
                    ticketingPending, pnr, ticketNumbers, testMode, seatRefundAmount, passengers, cancelRuleText, meetingPoint, null, null);
        }
        public Item withSpecialRequest(String text, String guests) {
            return new Item(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline,
                    serviceFee, ticketingPending, pnr, ticketNumbers, testMode, seatRefundAmount, passengers, cancelRuleText,
                    meetingPoint, text, guests, hotelId);
        }
        /** meetingPoint: a TOUR item's meeting place for the confirmation mail (contract 9.3), null otherwise. */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                    Boolean ticketingPending, String pnr, List<String> ticketNumbers, Boolean testMode,
                    BigDecimal seatRefundAmount, List<Passenger> passengers, String cancelRuleText) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee,
                    ticketingPending, pnr, ticketNumbers, testMode, seatRefundAmount, passengers, cancelRuleText, null);
        }
        /** PERSONA-FIXES 6.4: passengers (names and seat only, never an identity number) and the cancellation line of the order page. */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                    Boolean ticketingPending, String pnr, List<String> ticketNumbers, Boolean testMode,
                    BigDecimal seatRefundAmount) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee,
                    ticketingPending, pnr, ticketNumbers, testMode, seatRefundAmount, null, null);
        }
        /** seatRefundAmount: a ticketed DUFFEL item whose seat the airline refused, the amount refunded (SEAT-MAP 6.3). */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                    Boolean ticketingPending, String pnr, List<String> ticketNumbers, Boolean testMode) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee,
                    ticketingPending, pnr, ticketNumbers, testMode, null);
        }
        /** pnr: booking code of a ticketed flight or a BUS item (6.4); ticketNumbers/testMode: only a DUFFEL flight item, null otherwise. */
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

    /**
     * A passenger or the lead guest of an item: name and seat (KVKK, PERSONA-FIXES 6.4), seat null when none; guardian:
     * the guardian's name of a minor bus passenger (DECISIONS-3112 3.1), never the phone, null otherwise.
     */
    public record Passenger(String name, String seat, String guardian) {
        public Passenger(String name, String seat) {
            this(name, seat, null);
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

    /** COMPANY-CUSTOMERS-CONTRACT 3.4: set only on ORDER_DOCUMENT_ACCOUNTING, the customer's stored accounting address. */
    private String recipientEmail;
    public String getRecipientEmail() { return recipientEmail; }
    public void setRecipientEmail(String v) { this.recipientEmail = v; }
    /** s5-kurumsal-3: ORDER_DOCUMENT_ACCOUNTING only, the order's cost or project code (D132), else null. */
    private String costCode;
    public String getCostCode() { return costCode; }
    public void setCostCode(String v) { this.costCode = v; }
}
