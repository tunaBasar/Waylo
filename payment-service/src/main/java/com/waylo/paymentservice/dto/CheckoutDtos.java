package com.waylo.paymentservice.dto;

import java.time.Instant;
import java.util.UUID;

/** IYZICO-CONTRACT.md 3.1 hosted checkout API. */
public final class CheckoutDtos {

    private CheckoutDtos() {}

    /** client WEB or MOBILE; returnUrl only for MOBILE (waylo://, exp:// in dev). */
    public record CheckoutRequest(String client, String returnUrl) {}

    public record CheckoutResponse(UUID intentId, UUID orderId, UUID sessionId, String paymentPageUrl, Instant expiresAt) {}

    public record CheckoutModeResponse(String checkoutMode, String provider, boolean testMode) {}
}
