package com.waylo.flightseatinventoryservice.supplier.duffel;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Component;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.zip.GZIPInputStream;

/**
 * Plain JDK HttpClient transport to api.duffel.com (DUFFEL-ADAPTER-CONTRACT.md sections 0 and 1). Gzip is undone here by
 * hand (Spring's JDK request factory mangled uncompressed bodies). The token only lives in the Authorization header; it
 * is never logged, printed or put into an exception message.
 */
@Component
@Conditional(DuffelEnabledCondition.class)
public class DuffelHttpTransport implements DuffelTransport {

    private static final Logger log = LoggerFactory.getLogger(DuffelHttpTransport.class);
    static final String LIVE_PREFIX = "duffel_live_";
    static final String LIVE_BLOCKED = "Canlı Duffel anahtarı kapalı (D94: önce kullanıcı kararı)";
    /** Order creation, payment and cancellation confirm can be slow at Duffel; cutting them early leaves TICKETING_UNKNOWN. */
    static final Duration SLOW_CALL_TIMEOUT = Duration.ofSeconds(90);

    private final HttpClient http;
    private final String token;
    private final String baseUrl;
    private final Duration requestTimeout;
    private final boolean live;

    public DuffelHttpTransport(@Value("${waylo.flight.duffel.access-token}") String token,
                               @Value("${waylo.flight.duffel.base-url:https://api.duffel.com}") String baseUrl,
                               @Value("${waylo.flight.duffel.request-timeout-ms:15000}") long requestTimeoutMs,
                               @Value("${waylo.flight.duffel.allow-live:false}") boolean allowLive) {
        this.live = checkMode(token, allowLive);
        this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
        this.token = token;
        this.baseUrl = baseUrl;
        this.requestTimeout = Duration.ofMillis(requestTimeoutMs);
        log.info(live ? "Duffel adapter active (live mode)" : "Duffel adapter active (test mode)");
    }

    /** Returns true for a live token; a live token without allow-live stops startup (D94). */
    static boolean checkMode(String token, boolean allowLive) {
        boolean live = token != null && token.startsWith(LIVE_PREFIX);
        if (live && !allowLive) {
            throw new IllegalStateException(LIVE_BLOCKED);
        }
        return live;
    }

    @Override
    public boolean testMode() { return !live; }

    /** 90 s for POST /air/orders, POST /air/payments and a cancellation confirm; the configured timeout otherwise. */
    static Duration timeoutFor(String method, String pathAndQuery, Duration standard) {
        String path = pathAndQuery.split("\\?", 2)[0];
        boolean slow = "POST".equals(method) && (path.equals("/air/orders") || path.equals("/air/payments")
                || (path.startsWith("/air/order_cancellations/") && path.endsWith("/actions/confirm")));
        return slow ? SLOW_CALL_TIMEOUT : standard;
    }

    HttpRequest request(String method, String pathAndQuery, String jsonBody) {
        // the caller encodes query values; the URI is used as is
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(baseUrl + pathAndQuery))
                .timeout(timeoutFor(method, pathAndQuery, requestTimeout))
                .header("Authorization", "Bearer " + token)
                .header("Duffel-Version", "v2")
                .header("Accept", "application/json")
                .header("Accept-Encoding", "gzip");
        if (jsonBody != null) {
            b.header("Content-Type", "application/json")
                    .method(method, HttpRequest.BodyPublishers.ofByteArray(jsonBody.getBytes(StandardCharsets.UTF_8)));
        } else {
            b.method(method, HttpRequest.BodyPublishers.noBody());
        }
        return b.build();
    }

    @Override
    public Response send(String method, String pathAndQuery, String jsonBody) {
        try {
            HttpResponse<byte[]> res = http.send(request(method, pathAndQuery, jsonBody), HttpResponse.BodyHandlers.ofByteArray());
            return new Response(res.statusCode(),
                    readBody(res.body(), res.headers().firstValue("Content-Encoding").orElse(null)));
        } catch (IOException | UncheckedIOException e) {
            throw new DuffelApiException(0, "timeout", "timeout", "Duffel did not answer: " + e.getClass().getSimpleName(), null);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new DuffelApiException(0, "timeout", "timeout", "Duffel did not answer: interrupted", null);
        }
    }

    /** Gunzips when Content-Encoding says gzip or the gzip magic bytes are present; a plain body is read as is. */
    static String readBody(byte[] raw, String contentEncoding) {
        if (raw == null) {
            return "";
        }
        boolean magic = raw.length > 2 && (raw[0] & 0xff) == 0x1f && (raw[1] & 0xff) == 0x8b;
        if (magic || (raw.length > 0 && "gzip".equalsIgnoreCase(contentEncoding))) {
            try (GZIPInputStream gz = new GZIPInputStream(new ByteArrayInputStream(raw))) {
                raw = gz.readAllBytes();
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }
        return new String(raw, StandardCharsets.UTF_8);
    }
}
