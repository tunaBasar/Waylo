package com.waylo.paymentservice.provider.iyzico;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * iyzico configuration (IYZICO-CONTRACT.md 1). {@link #validate} refuses to start without both keys (naming the missing
 * variable, never a value) and refuses a live key or the live URL unless allowLive. toString never prints the keys.
 */
public record IyzicoSettings(String apiKey, String secretKey, String baseUrl, boolean allowLive, BigDecimal feeReserveRate) {

    public static final String SANDBOX_URL = "https://sandbox-api.iyzipay.com";
    public static final String LIVE_URL = "https://api.iyzipay.com";
    public static final BigDecimal DEFAULT_FEE_RESERVE = new BigDecimal("0.05");

    public IyzicoSettings {
        baseUrl = baseUrl == null || baseUrl.isBlank() ? SANDBOX_URL : baseUrl.trim().replaceAll("/+$", "");
        feeReserveRate = feeReserveRate == null ? DEFAULT_FEE_RESERVE : feeReserveRate;
    }

    public IyzicoSettings validate() {
        List<String> missing = new ArrayList<>();
        if (apiKey == null || apiKey.isBlank()) missing.add("IYZICO_API_KEY");
        if (secretKey == null || secretKey.isBlank()) missing.add("IYZICO_SECRET_KEY");
        if (!missing.isEmpty()) {
            throw new IllegalStateException("waylo.payments.provider=IYZICO needs " + String.join(" and ", missing));
        }
        boolean liveKey = !apiKey.trim().startsWith("sandbox-") || !secretKey.trim().startsWith("sandbox-");
        boolean liveUrl = !baseUrl.startsWith(SANDBOX_URL);
        if ((liveKey || liveUrl) && !allowLive) {
            throw new IllegalStateException("iyzico live " + (liveUrl ? "URL" : "keys") + " refused: set "
                    + "waylo.payments.iyzico.allow-live=true only after the user decided to take live payments");
        }
        if (feeReserveRate.signum() < 0 || feeReserveRate.compareTo(BigDecimal.ONE) >= 0) {
            throw new IllegalStateException("waylo.payments.iyzico.fee-reserve-rate must be in [0, 1)");
        }
        return this;
    }

    @Override
    public String toString() {
        return "IyzicoSettings[baseUrl=" + baseUrl + ", allowLive=" + allowLive + ", feeReserveRate=" + feeReserveRate + "]";
    }
}
