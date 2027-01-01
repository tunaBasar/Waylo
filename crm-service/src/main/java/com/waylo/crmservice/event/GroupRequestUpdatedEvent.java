package com.waylo.crmservice.event;

import java.util.UUID;

/**
 * group-request-events, token groupRequestUpdated (DECISIONS-3112-CONTRACT 7.3 mails). Carries no passenger or contact
 * data. OFFERED carries the offer summary (COMPANY-CUSTOMERS-CONTRACT 1.5), MESSAGE says operations wrote.
 */
public class GroupRequestUpdatedEvent extends BaseEvent {
    public enum Kind { RECEIVED, OFFERED, ACCEPTED, DECLINED, EXPIRED, CLOSED, MESSAGE, STEP }

    /** D152 (3): the step operations ticked (kind STEP): CONTRACT_SENT, DEPOSIT_RECEIVED or CONFIRMED. */
    private String step;
    public String getStep() { return step; }
    public void setStep(String step) { this.step = step; }

    /** COMPANY-CUSTOMERS-CONTRACT 1.5: the offer itself for the OFFERED mail (no passenger or contact data). */
    /** base, vat, accommodationTax: w1-operasyon-4, the line's share of the sums (null on older events). */
    public record OfferLine(String description, int quantity, java.math.BigDecimal amount, java.math.BigDecimal base,
                            java.math.BigDecimal vat, java.math.BigDecimal accommodationTax) {}
    public record VatLine(java.math.BigDecimal rate, java.math.BigDecimal amount) {}
    public record OfferSummary(int versionNo, String validUntil, java.util.List<OfferLine> lines,
                               java.math.BigDecimal base, java.util.List<VatLine> vat, java.math.BigDecimal accommodationTax,
                               java.math.BigDecimal total, java.math.BigDecimal perPerson, int people) {}

    private OfferSummary offer;

    private UUID requestId;
    private UUID customerId;
    private String organizationName;
    private Kind kind;

    public GroupRequestUpdatedEvent() { super("GROUP_REQUEST_UPDATED", "crm-service"); }

    public GroupRequestUpdatedEvent(UUID requestId, UUID customerId, String organizationName, Kind kind) {
        this();
        this.requestId = requestId;
        this.customerId = customerId;
        this.organizationName = organizationName;
        this.kind = kind;
    }

    public UUID getRequestId() { return requestId; }
    public void setRequestId(UUID requestId) { this.requestId = requestId; }
    public UUID getCustomerId() { return customerId; }
    public void setCustomerId(UUID customerId) { this.customerId = customerId; }
    public String getOrganizationName() { return organizationName; }
    public void setOrganizationName(String organizationName) { this.organizationName = organizationName; }
    public Kind getKind() { return kind; }
    public void setKind(Kind kind) { this.kind = kind; }
    public OfferSummary getOffer() { return offer; }
    public void setOffer(OfferSummary offer) { this.offer = offer; }
}
