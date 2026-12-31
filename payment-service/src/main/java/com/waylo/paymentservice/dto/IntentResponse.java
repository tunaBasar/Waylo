package com.waylo.paymentservice.dto;

import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
import com.waylo.paymentservice.provider.CheckoutMode;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * testMode is true when provider is TEST: the UI must then show the "TEST ODEME" label. checkoutMode (IYZICO-CONTRACT.md
 * 3.1): TEST_BUTTONS (confirm with a TEST token) or HOSTED_PAGE (POST .../checkout). failureMessage: the provider's
 * customer text of a failed hosted payment.
 */
public record IntentResponse(UUID id, UUID orderId, BigDecimal amount, String currency, PaymentIntentStatus status,
                             String provider, boolean testMode, String failureCode, Instant createdAt, Instant updatedAt,
                             String checkoutMode, String failureMessage) {
    public static IntentResponse from(PaymentIntent p) {
        return new IntentResponse(p.getId(), p.getOrderId(), p.getAmount(), p.getCurrency(), p.getStatus(),
                p.getProvider(), "TEST".equals(p.getProvider()), p.getFailureCode(), p.getCreatedAt(), p.getUpdatedAt(),
                CheckoutMode.of(p.getProvider()), p.getFailureMessage() != null ? p.getFailureMessage() : failureText(p.getFailureCode()));
    }

    /** Customer text of Waylo's own failure codes (a provider's card failure carries its own Turkish errorMessage). */
    static String failureText(String code) {
        if (code == null) return null;
        return switch (code) {
            case "CARD_DECLINED", "TEST_DECLINE" -> "Kart reddedildi.";
            case "FRAUD_REJECTED" -> "Ödeme güvenlik kontrolünden geçmedi.";
            case "PROVIDER_MISMATCH" -> "Ödeme doğrulanamadı, tahsilat iptal edildi.";
            case "ORDER_EXPIRED_REFUNDED" -> "Rezervasyon süresi dolduğu için ödeme iptal edildi.";
            case "ORDER_CANCELLED_NOT_CHARGED" -> "Sipariş iptal edildiği için ödeme alınmadı, kartınızdan para çekilmedi.";
            default -> "Ödeme tamamlanamadı.";
        };
    }
}
