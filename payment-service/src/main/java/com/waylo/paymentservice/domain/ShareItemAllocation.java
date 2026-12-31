package com.waylo.paymentservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Split bill (SPLIT-BILL-CONTRACT.md 7.1, V12): the exact part of one order item paid by one share intent, with its supplier
 * and platform-cost parts and the provider item ref of that share payment. Commission part = amount + platformCost - supplierAmount.
 */
@Entity
@Table(name = "share_item_allocations")
public class ShareItemAllocation {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "payment_intent_id", nullable = false, updatable = false)
    private UUID paymentIntentId;

    @Column(name = "order_id", nullable = false, updatable = false)
    private UUID orderId;

    @Column(name = "order_item_id", nullable = false, updatable = false)
    private UUID orderItemId;

    @Column(name = "amount", nullable = false, updatable = false, precision = 12, scale = 2)
    private BigDecimal amount;

    @Column(name = "supplier_amount", nullable = false, updatable = false, precision = 12, scale = 2)
    private BigDecimal supplierAmount;

    @Column(name = "platform_cost", nullable = false, updatable = false, precision = 12, scale = 2)
    private BigDecimal platformCost;

    /** 12.21: this share's part of the item's service fee; null on rows stored before (no fee part). */
    @Column(name = "service_fee_amount", updatable = false, precision = 12, scale = 2)
    private BigDecimal serviceFeeAmount;

    public BigDecimal getServiceFeeAmount() { return serviceFeeAmount; }
    public void setServiceFeeAmount(BigDecimal v) { this.serviceFeeAmount = v; }
    /** The fee part, 0 when none was stored. */
    public BigDecimal feePart() { return serviceFeeAmount == null ? BigDecimal.ZERO.setScale(2) : serviceFeeAmount; }

    @Column(name = "provider_item_ref", updatable = false)
    private String providerItemRef;

    /** HELD -> RELEASED | REFUNDED. */
    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 16)
    private EscrowStatus status;

    @Column(name = "settled_at")
    private Instant settledAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public ShareItemAllocation() {}

    /** Commission part of this allocation (7.1). */
    public BigDecimal commissionAmount() {
        return amount.add(platformCost).subtract(supplierAmount);
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getPaymentIntentId() { return paymentIntentId; }
    public void setPaymentIntentId(UUID paymentIntentId) { this.paymentIntentId = paymentIntentId; }
    public UUID getOrderId() { return orderId; }
    public void setOrderId(UUID orderId) { this.orderId = orderId; }
    public UUID getOrderItemId() { return orderItemId; }
    public void setOrderItemId(UUID orderItemId) { this.orderItemId = orderItemId; }
    public BigDecimal getAmount() { return amount; }
    public void setAmount(BigDecimal amount) { this.amount = amount; }
    public BigDecimal getSupplierAmount() { return supplierAmount; }
    public void setSupplierAmount(BigDecimal supplierAmount) { this.supplierAmount = supplierAmount; }

    /** IYZICO-CONTRACT.md 4.1: this share payment's subMerchantPrice for the item (0 for TEST). */
    @Column(name = "provider_settled_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal providerSettledAmount = BigDecimal.ZERO;

    public BigDecimal getProviderSettledAmount() { return providerSettledAmount == null ? BigDecimal.ZERO : providerSettledAmount; }
    public void setProviderSettledAmount(BigDecimal providerSettledAmount) { this.providerSettledAmount = providerSettledAmount; }
    public BigDecimal getPlatformCost() { return platformCost; }
    public void setPlatformCost(BigDecimal platformCost) { this.platformCost = platformCost; }
    public String getProviderItemRef() { return providerItemRef; }
    public void setProviderItemRef(String providerItemRef) { this.providerItemRef = providerItemRef; }
    public EscrowStatus getStatus() { return status; }
    public void setStatus(EscrowStatus status) { this.status = status; }
    public Instant getSettledAt() { return settledAt; }
    public void setSettledAt(Instant settledAt) { this.settledAt = settledAt; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
