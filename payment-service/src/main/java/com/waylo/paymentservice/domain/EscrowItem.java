package com.waylo.paymentservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** One per OrderItem. Money held for the item. The commission rate and amounts are snapshots taken at capture time. */
@Entity
@Table(name = "escrow_items")
public class EscrowItem {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "payment_intent_id", nullable = false, updatable = false)
    private UUID paymentIntentId;

    @Column(name = "order_id", nullable = false, updatable = false)
    private UUID orderId;

    @Column(name = "order_item_id", nullable = false, updatable = false, unique = true)
    private UUID orderItemId;

    @Enumerated(EnumType.STRING)
    @Column(name = "vertical", nullable = false, length = 20, updatable = false)
    private Vertical vertical;

    @Column(name = "supplier_organization_id", nullable = false, updatable = false)
    private UUID supplierOrganizationId;

    @Column(name = "gross_amount", nullable = false, precision = 12, scale = 2, updatable = false)
    private BigDecimal grossAmount;

    /** What the customer paid for this item (net). gross_amount stays the supplier price and the commission base. */
    @Column(name = "charged_amount", nullable = false, precision = 12, scale = 2, updatable = false)
    private BigDecimal chargedAmount;

    @Column(name = "discount_amount", nullable = false, precision = 12, scale = 2, updatable = false)
    private BigDecimal discountAmount = BigDecimal.ZERO;

    @Column(name = "discount_funded_by", length = 20, updatable = false)
    private String discountFundedBy;

    @Column(name = "commission_rate", nullable = false, precision = 5, scale = 4, updatable = false)
    private BigDecimal commissionRate;

    @Column(name = "commission_amount", nullable = false, precision = 12, scale = 2, updatable = false)
    private BigDecimal commissionAmount;

    @Column(name = "supplier_amount", nullable = false, precision = 12, scale = 2, updatable = false)
    private BigDecimal supplierAmount;

    @Column(name = "currency", nullable = false, length = 3, columnDefinition = "bpchar(3)", updatable = false)
    private String currency;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private EscrowStatus status = EscrowStatus.HELD;

    @Enumerated(EnumType.STRING)
    @Column(name = "release_trigger", nullable = false, length = 20, updatable = false)
    private ReleaseTrigger releaseTrigger;

    /** Why a RELEASED/REFUNDED item left escrow: REDEMPTION, TICKETING, CANCEL_NO_REFUND, NO_SHOW, CANCEL_REFUND. */
    @Column(name = "settlement_reason", length = 30)
    private String settlementReason;

    @Column(name = "provider_item_ref")
    private String providerItemRef;

    /** BUS-COMPLIANCE 10.2: the open-ticket coupon that (partly) paid this item: its source order and full value, else null. */
    @Column(name = "open_ticket_source_order_id")
    private java.util.UUID openTicketSourceOrderId;

    @Column(name = "open_ticket_amount", precision = 12, scale = 2)
    private BigDecimal openTicketAmount;

    @Column(name = "held_at", nullable = false, updatable = false)
    private Instant heldAt;

    @Column(name = "released_at")
    private Instant releasedAt;

    @Column(name = "refunded_at")
    private Instant refundedAt;

    @Version
    @Column(name = "version", nullable = false)
    private Long version;

    public EscrowItem() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getPaymentIntentId() { return paymentIntentId; }
    public void setPaymentIntentId(UUID paymentIntentId) { this.paymentIntentId = paymentIntentId; }
    public UUID getOrderId() { return orderId; }
    public void setOrderId(UUID orderId) { this.orderId = orderId; }
    public UUID getOrderItemId() { return orderItemId; }
    public void setOrderItemId(UUID orderItemId) { this.orderItemId = orderItemId; }
    public Vertical getVertical() { return vertical; }
    public void setVertical(Vertical vertical) { this.vertical = vertical; }
    public UUID getSupplierOrganizationId() { return supplierOrganizationId; }
    public void setSupplierOrganizationId(UUID supplierOrganizationId) { this.supplierOrganizationId = supplierOrganizationId; }
    public BigDecimal getGrossAmount() { return grossAmount; }
    public void setGrossAmount(BigDecimal grossAmount) { this.grossAmount = grossAmount; }
    public BigDecimal getChargedAmount() { return chargedAmount; }
    public void setChargedAmount(BigDecimal chargedAmount) { this.chargedAmount = chargedAmount; }
    public BigDecimal getDiscountAmount() { return discountAmount; }
    public void setDiscountAmount(BigDecimal discountAmount) { this.discountAmount = discountAmount; }
    public String getDiscountFundedBy() { return discountFundedBy; }
    public void setDiscountFundedBy(String discountFundedBy) { this.discountFundedBy = discountFundedBy; }
    public BigDecimal getCommissionRate() { return commissionRate; }
    public void setCommissionRate(BigDecimal commissionRate) { this.commissionRate = commissionRate; }
    public BigDecimal getCommissionAmount() { return commissionAmount; }
    public void setCommissionAmount(BigDecimal commissionAmount) { this.commissionAmount = commissionAmount; }
    public BigDecimal getSupplierAmount() { return supplierAmount; }
    public void setSupplierAmount(BigDecimal supplierAmount) { this.supplierAmount = supplierAmount; }

    /** IYZICO-CONTRACT.md 4.1: paid by the provider to the sub-merchant on approval; the payout wallet owes only the rest. */
    @Column(name = "provider_settled_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal providerSettledAmount = BigDecimal.ZERO;

    /** 4.3: the provider refused the refund of this released item; an admin refunds it in the provider's panel. */
    @Column(name = "refund_needs_admin", nullable = false)
    private boolean refundNeedsAdmin;

    /** SEAT-MAP-CONTRACT.md 6.3 (V22): refunded at settle-ticketed for refused Duffel seats; 0 when none. */
    @Column(name = "seat_refund_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal seatRefundAmount = BigDecimal.ZERO;

    public BigDecimal getSeatRefundAmount() { return seatRefundAmount == null ? BigDecimal.ZERO : seatRefundAmount; }
    public void setSeatRefundAmount(BigDecimal v) { this.seatRefundAmount = v; }

    /** IYZICO-CONTRACT.md 9.1: e-ticaret stopajı snapshot at capture (null base: not withheld, e.g. FLIGHT). */
    @Column(name = "withholding_base", precision = 12, scale = 2, updatable = false)
    private BigDecimal withholdingBase;

    @Column(name = "withholding_rate", precision = 6, scale = 4, updatable = false)
    private BigDecimal withholdingRate;

    @Column(name = "withholding_tax_amount", nullable = false, precision = 12, scale = 2, updatable = false)
    private BigDecimal withholdingTaxAmount = BigDecimal.ZERO;

    @Column(name = "withholding_reversed_at")
    private Instant withholdingReversedAt;

    public BigDecimal getWithholdingBase() { return withholdingBase; }
    public void setWithholdingBase(BigDecimal v) { this.withholdingBase = v; }
    public BigDecimal getWithholdingRate() { return withholdingRate; }
    public void setWithholdingRate(BigDecimal v) { this.withholdingRate = v; }
    public BigDecimal getWithholdingTaxAmount() { return withholdingTaxAmount; }
    public void setWithholdingTaxAmount(BigDecimal v) { this.withholdingTaxAmount = v; }
    public Instant getWithholdingReversedAt() { return withholdingReversedAt; }
    public void setWithholdingReversedAt(Instant v) { this.withholdingReversedAt = v; }

    public BigDecimal getProviderSettledAmount() { return providerSettledAmount == null ? BigDecimal.ZERO : providerSettledAmount; }
    public void setProviderSettledAmount(BigDecimal providerSettledAmount) { this.providerSettledAmount = providerSettledAmount; }
    public boolean isRefundNeedsAdmin() { return refundNeedsAdmin; }
    public void setRefundNeedsAdmin(boolean refundNeedsAdmin) { this.refundNeedsAdmin = refundNeedsAdmin; }
    /** 4.2: the part of the supplier share the payout wallet pays ("Waylo tarafından ödenecek"). */
    public BigDecimal getWayloPayableAmount() {
        // A refunded or open-ticket item is never paid out (PAYOUT-CONTRACT 2). Only the earnings screen reads this.
        // D136: nor is a TICKETING item (airline money)
        if (status == EscrowStatus.REFUNDED || "CANCEL_OPEN_TICKET".equals(settlementReason) || "TICKETING".equals(settlementReason)) return BigDecimal.ZERO;
        return supplierAmount == null ? BigDecimal.ZERO : supplierAmount.subtract(getProviderSettledAmount());
    }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public EscrowStatus getStatus() { return status; }
    public void setStatus(EscrowStatus status) { this.status = status; }
    public ReleaseTrigger getReleaseTrigger() { return releaseTrigger; }
    public void setReleaseTrigger(ReleaseTrigger releaseTrigger) { this.releaseTrigger = releaseTrigger; }
    public String getSettlementReason() { return settlementReason; }
    public void setSettlementReason(String settlementReason) { this.settlementReason = settlementReason; }
    public String getProviderItemRef() { return providerItemRef; }
    public void setProviderItemRef(String providerItemRef) { this.providerItemRef = providerItemRef; }
    public java.util.UUID getOpenTicketSourceOrderId() { return openTicketSourceOrderId; }
    public void setOpenTicketSourceOrderId(java.util.UUID v) { this.openTicketSourceOrderId = v; }
    public BigDecimal getOpenTicketAmount() { return openTicketAmount; }
    public void setOpenTicketAmount(BigDecimal v) { this.openTicketAmount = v; }
    public Instant getHeldAt() { return heldAt; }
    public void setHeldAt(Instant heldAt) { this.heldAt = heldAt; }
    public Instant getReleasedAt() { return releasedAt; }
    public void setReleasedAt(Instant releasedAt) { this.releasedAt = releasedAt; }
    public Instant getRefundedAt() { return refundedAt; }
    public void setRefundedAt(Instant refundedAt) { this.refundedAt = refundedAt; }
    public Long getVersion() { return version; }
}
