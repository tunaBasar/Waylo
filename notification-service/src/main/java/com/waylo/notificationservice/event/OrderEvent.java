package com.waylo.notificationservice.event;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/** Superset of package-booking order-events (ORDER_PAID, ORDER_CANCELLED, ORDER_CREATED, ORDER_ITEM_REDEEMED). */
@JsonIgnoreProperties(ignoreUnknown = true)
public class OrderEvent extends BaseEvent {
    private UUID orderId;
    private UUID customerId;
    private String currency;
    private BigDecimal totalAmount;
    private List<Item> items;
    private boolean paid;
    private BigDecimal refundAmount;
    // Split-bill events (SPLIT_INVITED, SPLIT_SHARE_DECLINED, SPLIT_CONSENT_CODE, SPLIT_COMPLETED, SPLIT_EXPIRED), see SPLIT-BILL-CONTRACT.md.
    /** Who gets the notification (falls back to customerId). recipientIds is used when one event addresses everyone. */
    private UUID recipientId;
    private List<UUID> recipientIds;
    private String ownerDisplayName;
    private String payerDisplayName;
    private String participantDisplayName;
    private BigDecimal shareAmount;
    /** D145: people the share pays for, null or 1 = one person. */
    private Integer shareParts;
    /** ISO instant, shown in Europe/Istanbul. */
    private String deadlineAt;
    /** One-time consent code: only for SPLIT_CONSENT_CODE, never logged (see toString). */
    private String consentCode;

    public OrderEvent() { super(); }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                       UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                       Boolean ticketingPending, String pnr, List<String> ticketNumbers, Boolean testMode,
                       BigDecimal seatRefundAmount, List<Passenger> passengers, String cancelRuleText, String meetingPoint,
                       String specialRequest, String otherGuests, UUID hotelId) {
        /** D149: hotelId of a HOTEL item (for the hotel's arrival facts in the mail), null otherwise or from older events. */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                    Boolean ticketingPending, String pnr, List<String> ticketNumbers, Boolean testMode,
                    BigDecimal seatRefundAmount, List<Passenger> passengers, String cancelRuleText, String meetingPoint,
                    String specialRequest, String otherGuests) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee,
                    ticketingPending, pnr, ticketNumbers, testMode, seatRefundAmount, passengers, cancelRuleText, meetingPoint,
                    specialRequest, otherGuests, null);
        }
        /** SPECIAL-REQUESTS-CONTRACT.md 3: the customer's special request and further guest names, null when none. */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                    Boolean ticketingPending, String pnr, List<String> ticketNumbers, Boolean testMode,
                    BigDecimal seatRefundAmount, List<Passenger> passengers, String cancelRuleText, String meetingPoint) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee,
                    ticketingPending, pnr, ticketNumbers, testMode, seatRefundAmount, passengers, cancelRuleText, meetingPoint, null, null);
        }
        /** meetingPoint: a TOUR item's meeting place as the agency wrote it (contract 9.3), null otherwise. */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                    Boolean ticketingPending, String pnr, List<String> ticketNumbers, Boolean testMode,
                    BigDecimal seatRefundAmount, List<Passenger> passengers, String cancelRuleText) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee,
                    ticketingPending, pnr, ticketNumbers, testMode, seatRefundAmount, passengers, cancelRuleText, null);
        }
        /** PERSONA-FIXES 6.4: passengers (name and seat, never an identity number) and the order page's cancellation line. */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                    Boolean ticketingPending, String pnr, List<String> ticketNumbers, Boolean testMode,
                    BigDecimal seatRefundAmount) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee,
                    ticketingPending, pnr, ticketNumbers, testMode, seatRefundAmount, null, null);
        }
        /** seatRefundAmount: a ticketed DUFFEL item whose seat the airline refused, refunded amount (SEAT-MAP-CONTRACT.md 6.3). */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                    Boolean ticketingPending, String pnr, List<String> ticketNumbers, Boolean testMode) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee,
                    ticketingPending, pnr, ticketNumbers, testMode, null);
        }
        /** pnr: booking code of a flight or BUS item (6.4); ticketNumbers/testMode: only a DUFFEL flight item, null otherwise. */
        public Item(String vertical, String description, String startsAt, String endsAt, BigDecimal amount,
                    UUID supplierOrganizationId, BigDecimal refundAmount, List<TaxLine> taxLines, String airline, BigDecimal serviceFee,
                    Boolean ticketingPending) {
            this(vertical, description, startsAt, endsAt, amount, supplierOrganizationId, refundAmount, taxLines, airline, serviceFee,
                    ticketingPending, null, null, null);
        }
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

    /** ORDER_PAID passenger or lead guest: name and seat only (PERSONA-FIXES 6.4). */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Passenger(String name, String seat, String guardian) {
        public Passenger(String name, String seat) {
            this(name, seat, null);
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record TaxLine(String type, BigDecimal amount) {
    }

    /** FLIGHT_TICKETED / FLIGHT_TICKETING_FAILED (token flightTicketing): one flown leg, ISO instants. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Segment(String flightNumber, String carrierName, String departureAirport, String arrivalAirport,
                          String departureTime, String arrivalTime) {
    }

    private String pnr;
    private List<String> ticketNumbers;
    private List<Segment> flightSegments;
    private String airline;
    private boolean testMode;
    /** FLIGHT_TICKETED: refunded amount of a Duffel seat the airline refused (SEAT-MAP-CONTRACT.md 6.3), null when none. */
    private BigDecimal seatRefundAmount;
    public BigDecimal getSeatRefundAmount() { return seatRefundAmount; }
    public void setSeatRefundAmount(BigDecimal v) { this.seatRefundAmount = v; }
    public String getPnr() { return pnr; }
    public void setPnr(String v) { this.pnr = v; }
    public List<String> getTicketNumbers() { return ticketNumbers; }
    public void setTicketNumbers(List<String> v) { this.ticketNumbers = v; }
    public List<Segment> getFlightSegments() { return flightSegments; }
    public void setFlightSegments(List<Segment> v) { this.flightSegments = v; }
    public String getAirline() { return airline; }
    public void setAirline(String v) { this.airline = v; }
    public boolean isTestMode() { return testMode; }
    public void setTestMode(boolean v) { this.testMode = v; }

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
    public boolean isPaid() { return paid; }
    public void setPaid(boolean v) { this.paid = v; }
    public BigDecimal getRefundAmount() { return refundAmount; }
    public void setRefundAmount(BigDecimal v) { this.refundAmount = v; }
    /** ORDER_CANCELLED: carrier text when the bus company cancelled the trip (BUS-COMPLIANCE 5.4), else null. */
    private String cancelReason;
    /** ORDER_CANCELLED: "Açık bilet" coupon of a late bus cancellation (BUS-COMPLIANCE 5.2), else null. */
    private String openTicketCode;
    private BigDecimal openTicketAmount;
    public String getCancelReason() { return cancelReason; }
    public void setCancelReason(String v) { this.cancelReason = v; }
    public String getOpenTicketCode() { return openTicketCode; }
    public void setOpenTicketCode(String v) { this.openTicketCode = v; }
    /** D105: one HOTEL/CAR/BUS item cancelled, the order stays active; items holds just that item. */
    private boolean itemCancel;
    public boolean isItemCancel() { return itemCancel; }
    public void setItemCancel(boolean v) { this.itemCancel = v; }

    /** ORDER_CANCELLED, COMPANY-CANCEL-HELP-CONTRACT (D139): SELLER or WAYLO when they cancelled, else null. */
    private String cancelledBy;
    /** D139: the order still has an active item after this cancel. */
    private boolean orderActive;
    public String getCancelledBy() { return cancelledBy; }
    public void setCancelledBy(String v) { this.cancelledBy = v; }
    public boolean isOrderActive() { return orderActive; }
    public void setOrderActive(boolean v) { this.orderActive = v; }
    public BigDecimal getOpenTicketAmount() { return openTicketAmount; }
    public void setOpenTicketAmount(BigDecimal v) { this.openTicketAmount = v; }
    public UUID getRecipientId() { return recipientId; }
    public void setRecipientId(UUID v) { this.recipientId = v; }
    public List<UUID> getRecipientIds() { return recipientIds; }
    public void setRecipientIds(List<UUID> v) { this.recipientIds = v; }
    public String getOwnerDisplayName() { return ownerDisplayName; }
    public void setOwnerDisplayName(String v) { this.ownerDisplayName = v; }
    public String getPayerDisplayName() { return payerDisplayName; }
    public void setPayerDisplayName(String v) { this.payerDisplayName = v; }
    public String getParticipantDisplayName() { return participantDisplayName; }
    public void setParticipantDisplayName(String v) { this.participantDisplayName = v; }
    public Integer getShareParts() { return shareParts; }
    public void setShareParts(Integer v) { this.shareParts = v; }
    public BigDecimal getShareAmount() { return shareAmount; }
    public void setShareAmount(BigDecimal v) { this.shareAmount = v; }
    public String getDeadlineAt() { return deadlineAt; }
    public void setDeadlineAt(String v) { this.deadlineAt = v; }
    public String getConsentCode() { return consentCode; }
    public void setConsentCode(String v) { this.consentCode = v; }

    /** Error handlers log failed records: keep the consent code out of any log line. */
    @Override
    public String toString() {
        return "OrderEvent{eventId=" + getEventId() + ", eventType=" + getEventType() + ", orderId=" + orderId + "}";
    }

    /** ORDER_CANCELLED of a split order (PERSONA-FIXES-CONTRACT.md 12.11): every payer's part of refundAmount, else empty. */
    public record PayerRefund(UUID userId, String displayName, BigDecimal amount) {}
    private List<PayerRefund> payerRefunds;
    public List<PayerRefund> getPayerRefunds() { return payerRefunds; }
    public void setPayerRefunds(List<PayerRefund> v) { this.payerRefunds = v; }

    /** COMPANY-CUSTOMERS-CONTRACT 3.4: ORDER_DOCUMENT_ACCOUNTING only, the customer's stored accounting address. */
    private String recipientEmail;
    public String getRecipientEmail() { return recipientEmail; }
    public void setRecipientEmail(String v) { this.recipientEmail = v; }
    /** s5-kurumsal-3: ORDER_DOCUMENT_ACCOUNTING only, the order's cost or project code (D132), else null. */
    private String costCode;
    public String getCostCode() { return costCode; }
    public void setCostCode(String v) { this.costCode = v; }
}
