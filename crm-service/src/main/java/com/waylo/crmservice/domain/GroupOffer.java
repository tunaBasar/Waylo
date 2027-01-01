package com.waylo.crmservice.domain;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** DECISIONS-3112-CONTRACT 7.3 offer of operations on a group request. Moves no money: payment is arranged by operations. */
@Entity
@Table(name = "group_offers")
public class GroupOffer {

    public enum Status { SENT, ACCEPTED, DECLINED, EXPIRED, SUPERSEDED }

    @Id
    private UUID id;
    @Column(name = "request_id", nullable = false, updatable = false)
    private UUID requestId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private Status status = Status.SENT;
    @Column(nullable = false, precision = 14, scale = 2)
    private BigDecimal total;
    @Column(nullable = false, length = 3, columnDefinition = "bpchar(3)")
    private String currency = "TRY";
    @Column(name = "valid_until", nullable = false)
    private LocalDate validUntil;
    @Column(length = 4000)
    private String conditions;
    @Column(name = "created_by", nullable = false, updatable = false)
    private UUID createdBy;
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
    @Column(name = "decided_at")
    private Instant decidedAt;
    @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.EAGER)
    @JoinColumn(name = "offer_id", nullable = false, updatable = false)
    @OrderBy("position ASC")
    private List<GroupOfferLine> lines = new ArrayList<>();

    @Column(name = "version_no", nullable = false, updatable = false)
    private int versionNo = 1;
    @Embedded
    private GroupOfferDetails details = new GroupOfferDetails();

    protected GroupOffer() {}

    public GroupOffer(UUID requestId, List<GroupOfferLine> lines, BigDecimal total, LocalDate validUntil, String conditions,
                      UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.requestId = requestId;
        this.lines.addAll(lines);
        this.total = total;
        this.validUntil = validUntil;
        this.conditions = conditions;
        this.createdBy = createdBy;
        this.createdAt = now;
    }

    /** The last day of validity is still valid (Europe/Istanbul calendar day of the caller). */
    public boolean expiredOn(LocalDate today) {
        return today.isAfter(validUntil);
    }

    public void decide(Status outcome, Instant now) {
        this.status = outcome;
        this.decidedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getRequestId() { return requestId; }
    public Status getStatus() { return status; }
    public BigDecimal getTotal() { return total; }
    public String getCurrency() { return currency; }
    public LocalDate getValidUntil() { return validUntil; }
    public String getConditions() { return conditions; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getDecidedAt() { return decidedAt; }
    public List<GroupOfferLine> getLines() { return lines; }
    public int getVersionNo() { return versionNo; }
    public GroupOfferDetails getDetails() { return details == null ? new GroupOfferDetails() : details; }

    /** COMPANY-CUSTOMERS-CONTRACT 1.2/1.4: version number and purchasing-file content, set once before the first save. */
    public GroupOffer withDetails(int versionNo, GroupOfferDetails details) {
        this.versionNo = versionNo;
        this.details = details;
        return this;
    }
}
