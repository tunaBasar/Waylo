package com.waylo.notificationservice.event;

import java.util.UUID;

/** group-request-events (DECISIONS-3112-CONTRACT 7.3). kind: RECEIVED | OFFERED | ACCEPTED | DECLINED | EXPIRED | CLOSED | MESSAGE. */
@com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
public class GroupRequestUpdatedEvent extends BaseEvent {
    private UUID requestId;
    private UUID customerId;
    private String organizationName;
    private String kind;

    public GroupRequestUpdatedEvent() { super("GROUP_REQUEST_UPDATED", "crm-service"); }

    public UUID getRequestId() { return requestId; }
    public void setRequestId(UUID requestId) { this.requestId = requestId; }
    public UUID getCustomerId() { return customerId; }
    public void setCustomerId(UUID customerId) { this.customerId = customerId; }
    public String getOrganizationName() { return organizationName; }
    public void setOrganizationName(String organizationName) { this.organizationName = organizationName; }
    public String getKind() { return kind; }
    public void setKind(String kind) { this.kind = kind; }

    /** COMPANY-CUSTOMERS-CONTRACT 1.5: the offer itself on OFFERED (null on every other kind and on older events). */
    @com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
    /** base, vat, accommodationTax: w1-operasyon-4, the line's share of the sums (null on older events). */
    public record OfferLine(String description, int quantity, java.math.BigDecimal amount, java.math.BigDecimal base,
                            java.math.BigDecimal vat, java.math.BigDecimal accommodationTax) {}
    @com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
    public record VatLine(java.math.BigDecimal rate, java.math.BigDecimal amount) {}
    @com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
    public record OfferSummary(int versionNo, String validUntil, java.util.List<OfferLine> lines, java.math.BigDecimal base,
                               java.util.List<VatLine> vat, java.math.BigDecimal accommodationTax, java.math.BigDecimal total,
                               java.math.BigDecimal perPerson, int people) {}

    private OfferSummary offer;
    /** D152 (3): the ticked step of kind STEP. */
    private String step;

    public String getStep() { return step; }
    public void setStep(String step) { this.step = step; }

    public OfferSummary getOffer() { return offer; }
    public void setOffer(OfferSummary offer) { this.offer = offer; }
}
