package com.waylo.paymentservice.dto;

import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;

import java.math.BigDecimal;
import java.util.UUID;

/** Split bill share intents (SPLIT-BILL-CONTRACT.md section 3), internal API used by package-booking-service. */
public final class ShareIntentDtos {

    private ShareIntentDtos() {}

    /**
     * amount/currency are the share as package-booking computed it; payerId is who will confirm (pay) the intent. offset
     * (optional, SPLIT-BILL-CONTRACT.md 7.1) = sum of the shares before this one in the canonical order; without it the
     * share keeps the legacy pro rata allocation.
     */
    public record ShareIntentRequest(@NotNull UUID shareId, @NotNull UUID payerId,
                                     @NotNull @Positive @Digits(integer = 10, fraction = 2) BigDecimal amount,
                                     @NotNull @Pattern(regexp = "^[A-Z]{3}$") String currency,
                                     @PositiveOrZero @Digits(integer = 10, fraction = 2) BigDecimal offset) {}

    /** intentId is confirmed by the payer with POST /api/payments/intents/{intentId}/confirm. */
    public record ShareIntentResponse(UUID intentId, UUID orderId, UUID shareId, UUID payerId, BigDecimal amount, String currency,
                                      PaymentIntentStatus status, String provider, boolean testMode, String checkoutMode) {
        public static ShareIntentResponse from(PaymentIntent p) {
            return new ShareIntentResponse(p.getId(), p.getOrderId(), p.getShareId(), p.getCustomerId(), p.getAmount(),
                    p.getCurrency(), p.getStatus(), p.getProvider(), "TEST".equals(p.getProvider()),
                    com.waylo.paymentservice.provider.CheckoutMode.of(p.getProvider()));
        }
    }
}
