package com.waylo.notificationservice.event;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** payment-service PAYOUT_REQUESTED. Sent to the admins by e-mail. */
@JsonIgnoreProperties(ignoreUnknown = true)
public class PayoutRequestedEvent extends BaseEvent {
    private UUID payoutId;
    private UUID organizationId;
    private String organizationName;
    private BigDecimal amount;
    private String currency;
    private Instant requestedAt;

    public PayoutRequestedEvent() { super("PAYOUT_REQUESTED", "payment-service"); }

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
