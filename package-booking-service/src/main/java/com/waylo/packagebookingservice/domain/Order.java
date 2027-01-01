package com.waylo.packagebookingservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Musterinin ticari islemi. PRODUCT-ARCHITECTURE.md SS5: Order(customerId, status, currency, quoteId).
 * Bir order tek settlement currency kullanir. v1 bir order/bir item kullanir (OrderServiceImpl
 * dogrular), model birden fazla OrderItem'a hazirdir (order_items.order_id FK, cascade).
 *
 * quoteId pricing-service henuz yok oldugu icin su an isaretci alandir, dogrulanmis quote
 * baglantisi sonraki is paketidir.
 */
@Entity
@Table(name = "orders")
public class Order {

    // Id is assigned by the service (hotel flow pre-generates it as hold orderCorrelationId), else in @PrePersist.
    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "customer_id", nullable = false, updatable = false)
    private UUID customerId;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private OrderStatus status = OrderStatus.PENDING;

    @Column(name = "currency", nullable = false, length = 3, columnDefinition = "bpchar(3)")
    private String currency;

    @Column(name = "quote_id")
    private UUID quoteId;

    @Column(name = "total_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal totalAmount;

    @Column(name = "notes", columnDefinition = "TEXT")
    private String notes;

    @Column(name = "hold_expires_at")
    private Instant holdExpiresAt;

    /** D118 (CURATED-PACKAGES-CONTRACT.md 4.4): the curated package the cart came from, null otherwise. */
    @Column(name = "curated_package_id", updatable = false)
    private UUID curatedPackageId;

    /** D116: when the payment confirmed the order (status CONFIRMED), set once; null before payment and for older orders. */
    @Column(name = "paid_at")
    private Instant paidAt;

    @Version
    @Column(name = "version", nullable = false)
    private Long version;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public Order() {}

    @PrePersist
    void assignId() {
        if (id == null) id = UUID.randomUUID();
    }

    public Instant getHoldExpiresAt() { return holdExpiresAt; }
    public void setHoldExpiresAt(Instant holdExpiresAt) { this.holdExpiresAt = holdExpiresAt; }

    public Instant getPaidAt() { return paidAt; }
    public void setPaidAt(Instant paidAt) { this.paidAt = paidAt; }

    public UUID getCuratedPackageId() { return curatedPackageId; }
    public void setCuratedPackageId(UUID curatedPackageId) { this.curatedPackageId = curatedPackageId; }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public UUID getCustomerId() { return customerId; }
    public void setCustomerId(UUID customerId) { this.customerId = customerId; }

    public OrderStatus getStatus() { return status; }
    public void setStatus(OrderStatus status) { this.status = status; }

    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }

    public UUID getQuoteId() { return quoteId; }
    public void setQuoteId(UUID quoteId) { this.quoteId = quoteId; }

    public BigDecimal getTotalAmount() { return totalAmount; }
    public void setTotalAmount(BigDecimal totalAmount) { this.totalAmount = totalAmount; }

    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }

    public Long getVersion() { return version; }
    public void setVersion(Long version) { this.version = version; }

    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }

    /** COMPANY-CUSTOMERS-CONTRACT 2.2 (V46): "Masraf ya da proje kodu", optional, at most 40 characters. */
    @Column(name = "cost_code", length = 40)
    private String costCode;

    public String getCostCode() { return costCode; }
    public void setCostCode(String costCode) { this.costCode = costCode; }
}
