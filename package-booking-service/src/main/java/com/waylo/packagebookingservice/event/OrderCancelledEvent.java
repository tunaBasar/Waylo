package com.waylo.packagebookingservice.event;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public class OrderCancelledEvent extends BaseEvent {
    private UUID orderId;
    private UUID customerId;
    /** true when the order had been paid (CONFIRMED) at cancel time. A PENDING order cancel moves no money. */
    private boolean paid;
    private String currency;
    /** Sum of item refund amounts decided at cancel (CANCELLATION-CONTRACT.md), zero when nothing was refunded. */
    private BigDecimal refundAmount;

    /** Per-item summary (supplierOrganizationId, refundAmount per item), used for partner e-mails. Null for PENDING cancels. */
    private List<OrderPaidEvent.Item> items;

    public OrderCancelledEvent() { super("ORDER_CANCELLED", "package-booking-service"); }

    public OrderCancelledEvent(UUID orderId, UUID customerId) {
        this();
        this.orderId = orderId;
        this.customerId = customerId;
    }

    public OrderCancelledEvent(UUID orderId, UUID customerId, boolean paid, String currency, BigDecimal refundAmount) {
        this(orderId, customerId);
        this.paid = paid;
        this.currency = currency;
        this.refundAmount = refundAmount;
    }

    public OrderCancelledEvent(UUID orderId, UUID customerId, boolean paid, String currency, BigDecimal refundAmount,
                               List<OrderPaidEvent.Item> items) {
        this(orderId, customerId, paid, currency, refundAmount);
        this.items = items;
    }

    public List<OrderPaidEvent.Item> getItems() { return items; }
    public void setItems(List<OrderPaidEvent.Item> items) { this.items = items; }
    public UUID getOrderId() { return orderId; }
    public void setOrderId(UUID orderId) { this.orderId = orderId; }
    public UUID getCustomerId() { return customerId; }
    public void setCustomerId(UUID customerId) { this.customerId = customerId; }
    public boolean isPaid() { return paid; }
    public void setPaid(boolean paid) { this.paid = paid; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public BigDecimal getRefundAmount() { return refundAmount; }
    public void setRefundAmount(BigDecimal refundAmount) { this.refundAmount = refundAmount; }

    /** BUS-COMPLIANCE 5.4: carrier text when the bus company cancelled the trip, else null. */
    private String cancelReason;
    /** BUS-COMPLIANCE 5.2: "Açık bilet" coupon of a late bus cancellation, else null. */
    private String openTicketCode;
    private BigDecimal openTicketAmount;
    public String getCancelReason() { return cancelReason; }
    public void setCancelReason(String v) { this.cancelReason = v; }
    public String getOpenTicketCode() { return openTicketCode; }
    public void setOpenTicketCode(String v) { this.openTicketCode = v; }
    public BigDecimal getOpenTicketAmount() { return openTicketAmount; }
    public void setOpenTicketAmount(BigDecimal v) { this.openTicketAmount = v; }

    /**
     * ITEM-CANCEL-CONTRACT.md (D105): true when one HOTEL, CAR or BUS item was cancelled and the order stays active (items holds
     * just that item). Absent/false = the whole order was cancelled, the mail keeps the whole-order text.
     */
    private boolean itemCancel;
    public boolean isItemCancel() { return itemCancel; }
    public void setItemCancel(boolean v) { this.itemCancel = v; }

    /** PERSONA-FIXES-CONTRACT.md 12.11: every payer's part of refundAmount of a split order; empty for a single payer order. */
    private List<com.waylo.packagebookingservice.dto.PayerRefund> payerRefunds = List.of();
    public List<com.waylo.packagebookingservice.dto.PayerRefund> getPayerRefunds() { return payerRefunds; }
    public void setPayerRefunds(List<com.waylo.packagebookingservice.dto.PayerRefund> v) { this.payerRefunds = v == null ? List.of() : v; }

    /** COMPANY-CANCEL-HELP-CONTRACT (D139): SELLER or WAYLO when they cancelled (the mail adds "Şimdi ne yapabilirsiniz?"), else null. */
    private String cancelledBy;
    /** D139: the order still has an active item after this cancel (the mail points to it). */
    private boolean orderActive;
    public String getCancelledBy() { return cancelledBy; }
    public void setCancelledBy(String v) { this.cancelledBy = v; }
    public boolean isOrderActive() { return orderActive; }
    public void setOrderActive(boolean v) { this.orderActive = v; }
}
