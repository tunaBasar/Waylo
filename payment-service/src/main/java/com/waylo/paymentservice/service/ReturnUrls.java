package com.waylo.paymentservice.service;

import com.waylo.paymentservice.exception.BadRequestException;

import java.net.URI;
import java.util.Locale;

/**
 * IYZICO-CONTRACT.md 1 and 3.1: where the customer's browser goes after the hosted page. WEB: the configured web return
 * URL. MOBILE: the app's own URL, only with the prefix waylo:// or (allowExpo, dev) exp:// and exps://; anything else is
 * 400 RETURN_URL_NOT_ALLOWED. Pure, static.
 */
public final class ReturnUrls {

    private ReturnUrls() {}

    public static String resolve(String client, String returnUrl, String webReturnUrl, boolean allowExpo) {
        if (!"MOBILE".equals(client)) return webReturnUrl;
        String url = returnUrl == null ? "" : returnUrl.trim();
        String lower = url.toLowerCase(Locale.ROOT);
        boolean ok = lower.startsWith("waylo://")
                || (allowExpo && (lower.startsWith("exp://") || lower.startsWith("exps://")));
        if (!ok || url.length() > 450 || url.chars().anyMatch(c -> c < 0x21 || c == '"' || c == '<' || c == '>')) {
            throw new BadRequestException("RETURN_URL_NOT_ALLOWED", "Return URL is not allowed");
        }
        return url;
    }

    /** returnUrl + ?intent=..&order=..&result=.. (or &... when it already has a query). The query is only a hint (3.1). */
    public static String withResult(String returnUrl, java.util.UUID intentId, java.util.UUID orderId, String result) {
        String sep = returnUrl.contains("?") ? "&" : "?";
        return returnUrl + sep + "intent=" + intentId + "&order=" + orderId + "&result=" + result;
    }

    /**
     * Callback URL: the configured public base, else the scheme and host the client reached the API on
     * (X-Forwarded-Proto / X-Forwarded-Host set by the gateway; localhost:8080 on web, 10.0.2.2:8080 in the emulator).
     */
    public static String callbackUrl(String configuredBase, String forwardedProto, String forwardedHost, String requestBase) {
        String base;
        if (configuredBase != null && !configuredBase.isBlank()) {
            base = configuredBase.trim();
        } else if (forwardedHost != null && !forwardedHost.isBlank()) {
            String host = forwardedHost.split(",")[0].trim();
            String proto = forwardedProto == null || forwardedProto.isBlank() ? "http" : forwardedProto.split(",")[0].trim();
            if (!proto.equals("http") && !proto.equals("https")) proto = "http";
            if (!host.matches("[A-Za-z0-9.\\-]+(:[0-9]{1,5})?")) throw new BadRequestException("BAD_REQUEST", "Invalid forwarded host");
            base = proto + "://" + host;
        } else {
            base = requestBase;
        }
        base = base.replaceAll("/+$", "");
        URI.create(base);
        return base + "/api/payments/hosted/callback";
    }
}
