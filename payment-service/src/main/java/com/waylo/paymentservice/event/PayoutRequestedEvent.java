package com.waylo.paymentservice.event;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** Partner requested a payout (D78). Notifies the admins by e-mail. Never carries any IBAN data. */
public class PayoutRequestedEvent extends BaseEvent {
    private UUID payoutId;
    private UUID organizationId;
    /** Null when payment-service does not know the name, the consumer then looks it up. */
    private String organizationName;
    private BigDecimal amount;
    private String currency;
    private Instant requestedAt;

    public PayoutRequestedEvent() { super("PAYOUT_REQUESTED", "payment-service"); }

    public PayoutRequestedEvent(UUID payoutId, UUID organizationId, String organizationName, BigDecimal amount,
                                String currency, Instant requestedAt) {
        this();
        this.payoutId = payoutId;
        this.organizationId = organizationId;
        this.organizationName = organizationName;
        this.amount = amount;
        this.currency = currency;
        this.requestedAt = requestedAt;
    }

    public UUID getPayoutId() { return payoutId; }
    public void setPayoutId(UUID payoutId) { this.payoutId = payoutId; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID organizationId) { this.organizationId = organizationId; }
    public String getOrganizationName() { return organizationName; }
    public void setOrganizationName(String organizationName) { this.organizationName = organizationName; }
    public BigDecimal getAmount() { return amount; }
    public void setAmount(BigDecimal amount) { this.amount = amount; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public Instant getRequestedAt() { return requestedAt; }
    public void setRequestedAt(Instant requestedAt) { this.requestedAt = requestedAt; }
}
