package com.waylo.crmservice.domain;

import com.waylo.crmservice.exception.BusinessRuleException;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

/** RM-36 support case on the customer's own order. Status flow: OPEN <-> ANSWERED, any -> CLOSED (terminal). */
@Entity
@Table(name = "support_cases")
public class SupportCase {

    public enum Status { OPEN, ANSWERED, CLOSED }

    /** D134: outcome of a dispute, information only (Waylo moves no money). */
    public enum Outcome { CUSTOMER_RIGHT, COMPANY_RIGHT, SETTLED }

    /**
     * GENERAL..PERSONAL_DATA (D144, KVKK requests): cases without an order (contract 11.1). DATE_CHANGE (V15, D138): a request to move the dates
     * of an order; it always carries the order and, like other order cases, its company.
     */
    public enum Topic {
        GENERAL, BEFORE_ORDER, ACCESSIBILITY, BUSINESS, PERSONAL_DATA, DATE_CHANGE;

        public boolean needsOrder() { return this == DATE_CHANGE; }
    }

    @Id
    private UUID id;
    @Column(name = "customer_id", nullable = false, updatable = false)
    private UUID customerId;
    /** Null for a case on a Waylo topic (contract 11.1). Set together with topic DATE_CHANGE (V15). */
    @Column(name = "order_id", updatable = false)
    private UUID orderId;
    @Enumerated(EnumType.STRING)
    @Column(length = 20, updatable = false)
    private Topic topic;
    @Column(name = "order_item_id", updatable = false)
    private UUID orderItemId;
    /** D148: the hotel of the item the case is about; null without a hotel item and for cases before V17. */
    @Column(name = "hotel_id")
    private UUID hotelId;

    @Column(name = "supplier_organization_id", updatable = false)
    private UUID supplierOrganizationId;
    @Column(nullable = false, length = 150, updatable = false)
    private String subject;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Status status = Status.OPEN;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Version
    private long version;
    /** D134: Waylo asked the company and waits for its answer since then; null when nobody waits. */
    @Column(name = "company_asked_at")
    private Instant companyAskedAt;
    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private Outcome outcome;
    @Column(name = "outcome_amount", precision = 12, scale = 2)
    private java.math.BigDecimal outcomeAmount;
    @Column(name = "outcome_currency", length = 3)
    private String outcomeCurrency;
    @Column(name = "outcome_reason", length = 1000)
    private String outcomeReason;
    @Column(name = "outcome_at")
    private Instant outcomeAt;
    @Column(name = "outcome_by")
    private UUID outcomeBy;

    protected SupportCase() {}

    public SupportCase(UUID customerId, UUID orderId, UUID orderItemId, UUID supplierOrganizationId, String subject, Instant now) {
        this(customerId, orderId, orderItemId, supplierOrganizationId, null, subject, now);
    }

    /** An order case, optionally on an order topic (only DATE_CHANGE). */
    public SupportCase(UUID customerId, UUID orderId, UUID orderItemId, UUID supplierOrganizationId, Topic topic, String subject, Instant now) {
        if (topic != null && !topic.needsOrder()) throw new IllegalArgumentException("Topic " + topic + " has no order");
        this.topic = topic;
        this.id = UUID.randomUUID();
        this.customerId = customerId;
        this.orderId = orderId;
        this.orderItemId = orderItemId;
        this.supplierOrganizationId = supplierOrganizationId;
        this.subject = subject;
        this.createdAt = now;
        this.updatedAt = now;
    }

    /** A case without an order: belongs to Waylo alone, no supplier organization. */
    public static SupportCase onTopic(UUID customerId, Topic topic, String subject, Instant now) {
        SupportCase c = new SupportCase(customerId, null, null, null, subject, now);
        c.topic = topic;
        return c;
    }

    /**
     * A new message moves the case: customer -> OPEN, partner/admin -> ANSWERED. D152 (4): while Waylo waits for the company
     * (companyAskedAt set) a Waylo message keeps it OPEN, so it stays in the operations queue. A CLOSED case accepts nothing.
     */
    public void onMessage(SupportMessage.Role role, Instant now) {
        if (status == Status.CLOSED) throw new BusinessRuleException("CASE_CLOSED", "This support case is closed");
        boolean waitsForCompany = companyAskedAt != null && role == SupportMessage.Role.ADMIN;
        status = role == SupportMessage.Role.CUSTOMER || waitsForCompany ? Status.OPEN : Status.ANSWERED;
        updatedAt = now;
    }

    public void askCompany(Instant now) {
        if (status == Status.CLOSED) throw new BusinessRuleException("CASE_CLOSED", "This support case is closed");
        companyAskedAt = now;
        status = Status.OPEN;   // D152 (4): "firmanın yanıtı bekleniyor" is work of operations
        updatedAt = now;
    }

    /** D152 (4): the company's answer is work for operations again: OPEN, and the fresh updatedAt puts it on top. */
    public void companyAnswered(Instant now) {
        companyAskedAt = null;
        if (status != Status.CLOSED) status = Status.OPEN;
        updatedAt = now;
    }

    public void decide(Outcome outcome, java.math.BigDecimal amount, String currency, String reason, UUID by, Instant now) {
        this.outcome = outcome;
        this.outcomeAmount = amount;
        this.outcomeCurrency = currency;
        this.outcomeReason = reason;
        this.outcomeBy = by;
        this.outcomeAt = now;
        this.updatedAt = now;
    }

    public Instant getCompanyAskedAt() { return companyAskedAt; }
    public Outcome getOutcome() { return outcome; }
    public java.math.BigDecimal getOutcomeAmount() { return outcomeAmount; }
    public String getOutcomeCurrency() { return outcomeCurrency; }
    public String getOutcomeReason() { return outcomeReason; }
    public Instant getOutcomeAt() { return outcomeAt; }

    public void close(Instant now) {
        if (status == Status.CLOSED) return;
        status = Status.CLOSED;
        updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getCustomerId() { return customerId; }
    public UUID getOrderId() { return orderId; }
    public Topic getTopic() { return topic; }
    public UUID getOrderItemId() { return orderItemId; }
    public UUID getSupplierOrganizationId() { return supplierOrganizationId; }
    public String getSubject() { return subject; }
    public Status getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }

    public UUID getHotelId() { return hotelId; }
    public void setHotelId(UUID hotelId) { this.hotelId = hotelId; }
}
