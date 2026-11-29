package com.waylo.packagebookingservice.event;

import java.time.Instant;
import java.util.UUID;

/**
 * SPLIT_CONSENT_CODE: payerId wants to pay userId's share. The one-time code goes ONLY to userId (in-app + e-mail).
 * The code must never be logged (toString leaves it out) and never returned to the payer.
 */
public class SplitConsentCodeEvent extends SplitEvent {

    private UUID payerId;
    private String payerDisplayName;
    private String consentCode;
    private Instant codeExpiresAt;

    public SplitConsentCodeEvent() { super("SPLIT_CONSENT_CODE"); }

    public UUID getPayerId() { return payerId; }
    public void setPayerId(UUID payerId) { this.payerId = payerId; }
    public String getPayerDisplayName() { return payerDisplayName; }
    public void setPayerDisplayName(String payerDisplayName) { this.payerDisplayName = payerDisplayName; }
    public String getConsentCode() { return consentCode; }
    public void setConsentCode(String consentCode) { this.consentCode = consentCode; }
    public Instant getCodeExpiresAt() { return codeExpiresAt; }
    public void setCodeExpiresAt(Instant codeExpiresAt) { this.codeExpiresAt = codeExpiresAt; }

    @Override
    public String toString() { return "SplitConsentCodeEvent{orderId=" + getOrderId() + ", shareId=" + getShareId() + "}"; }
}
