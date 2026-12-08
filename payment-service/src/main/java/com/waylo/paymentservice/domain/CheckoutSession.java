package com.waylo.paymentservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** IYZICO-CONTRACT.md 3.2: one hosted payment page session; id = iyzico conversationId. */
@Entity
@Table(name = "payment_checkout_sessions")
public class CheckoutSession {

    public enum Status { OPEN, COMPLETED, FAILED, EXPIRED, SUPERSEDED }

    public enum Client { WEB, MOBILE }

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "intent_id", nullable = false, updatable = false)
    private UUID intentId;

    @Column(name = "provider", nullable = false, length = 20)
    private String provider;

    @Column(name = "provider_token", length = 200, unique = true)
    private String providerToken;

    @Enumerated(EnumType.STRING)
    @Column(name = "client", nullable = false, length = 8)
    private Client client;

    @Column(name = "return_url", nullable = false, length = 500)
    private String returnUrl;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 12)
    private Status status;

    @Column(name = "failure_code", length = 100)
    private String failureCode;

    @Column(name = "basket_json", nullable = false, columnDefinition = "text")
    private String basketJson;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    public CheckoutSession() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getIntentId() { return intentId; }
    public void setIntentId(UUID intentId) { this.intentId = intentId; }
    public String getProvider() { return provider; }
    public void setProvider(String provider) { this.provider = provider; }
    public String getProviderToken() { return providerToken; }
    public void setProviderToken(String providerToken) { this.providerToken = providerToken; }
    public Client getClient() { return client; }
    public void setClient(Client client) { this.client = client; }
    public String getReturnUrl() { return returnUrl; }
    public void setReturnUrl(String returnUrl) { this.returnUrl = returnUrl; }
    public Status getStatus() { return status; }
    public void setStatus(Status status) { this.status = status; }
    public String getFailureCode() { return failureCode; }
    public void setFailureCode(String failureCode) { this.failureCode = failureCode; }
    public String getBasketJson() { return basketJson; }
    public void setBasketJson(String basketJson) { this.basketJson = basketJson; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getExpiresAt() { return expiresAt; }
    public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }
    public Instant getCompletedAt() { return completedAt; }
    public void setCompletedAt(Instant completedAt) { this.completedAt = completedAt; }
}
