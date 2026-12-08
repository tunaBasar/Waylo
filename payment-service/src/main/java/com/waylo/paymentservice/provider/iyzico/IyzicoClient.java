package com.waylo.paymentservice.provider.iyzico;

import com.waylo.paymentservice.provider.ProviderException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Map;
import java.util.function.Supplier;
import java.util.zip.GZIPInputStream;

/**
 * iyzico HTTP client (IYZICO-CONTRACT.md 1): JSON in and out, IYZWSv2 signed. Logs only method, path, HTTP status, errorCode,
 * conversationId and duration; never a body, a key, an IBAN, an identity number or card data.
 * status=failure becomes {@link ProviderException#rejected}; a network error or 5xx becomes an unavailable ProviderException.
 */
public class IyzicoClient {

    private static final Logger log = LoggerFactory.getLogger(IyzicoClient.class);
    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    private static final SecureRandom RANDOM = new SecureRandom();

    /** One HTTP exchange; returns HTTP status and body. Replaced by recorded JSON in unit tests. */
    public interface Transport {
        Response send(String method, String url, Map<String, String> headers, String body);
    }

    public record Response(int status, String body) {}

    private final IyzicoSettings settings;
    private final Transport transport;
    private final Supplier<String> rnd;

    public IyzicoClient(IyzicoSettings settings, Transport transport, Supplier<String> rnd) {
        this.settings = settings;
        this.transport = transport;
        this.rnd = rnd;
    }

    /** Production client: plain JDK HttpClient (Spring's JDK request factory read uncompressed bodies empty), connect 5 s, request 30 s. */
    public static IyzicoClient create(IyzicoSettings settings) {
        return new IyzicoClient(settings, httpTransport(), () -> Long.toString(Math.abs(RANDOM.nextLong())) + System.nanoTime());
    }

    static Transport httpTransport() {
        HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
        return (method, url, headers, body) -> {
            HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(30))
                    .header("Content-Type", "application/json")
                    .method(method, HttpRequest.BodyPublishers.ofByteArray(body.getBytes(StandardCharsets.UTF_8)));
            headers.forEach(b::header);
            try {
                HttpResponse<byte[]> res = http.send(b.build(), HttpResponse.BodyHandlers.ofByteArray());
                return new Response(res.statusCode(),
                        decode(res.body(), res.headers().firstValue("Content-Encoding").orElse(null)));
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("interrupted", e);
            }
        };
    }

    /** UTF-8 body, gunzipped by hand when Content-Encoding is gzip. */
    static String decode(byte[] raw, String contentEncoding) throws IOException {
        if (raw == null) {
            return "";
        }
        if (raw.length > 0 && "gzip".equalsIgnoreCase(contentEncoding)) {
            try (GZIPInputStream gz = new GZIPInputStream(new ByteArrayInputStream(raw))) {
                raw = gz.readAllBytes();
            }
        }
        return new String(raw, StandardCharsets.UTF_8);
    }

    public IyzicoSettings settings() { return settings; }

    public JsonNode post(String path, Map<String, Object> body) { return call("POST", path, body, true); }

    public JsonNode put(String path, Map<String, Object> body) { return call("PUT", path, body, true); }

    /** Like post, but status=failure is returned to the caller instead of thrown (CF retrieve: a declined card). */
    public JsonNode postLenient(String path, Map<String, Object> body) { return call("POST", path, body, false); }

    /** Serialised exactly once: the signed bytes are the sent bytes. */
    static String json(Map<String, Object> body) {
        return MAPPER.writeValueAsString(body);
    }

    private JsonNode call(String method, String path, Map<String, Object> body, boolean throwOnFailure) {
        String json = json(body);
        String random = rnd.get();
        Map<String, String> headers = Map.of(
                "Authorization", IyzicoSignature.authorization(settings.apiKey(), settings.secretKey(), random, path, json),
                "x-iyzi-rnd", random,
                "Accept", "application/json");
        Object conversationId = body.get("conversationId");
        long started = System.nanoTime();
        Response res;
        try {
            res = transport.send(method, settings.baseUrl() + path, headers, json);
        } catch (RuntimeException e) {
            log.warn("iyzico {} {} unreachable conversationId={} after {} ms: {}", method, path, conversationId,
                    (System.nanoTime() - started) / 1_000_000, e.getClass().getSimpleName());
            throw new ProviderException("iyzico unreachable", e);
        }
        long ms = (System.nanoTime() - started) / 1_000_000;
        if (res.status() >= 500) {
            log.warn("iyzico {} {} status={} conversationId={} {} ms", method, path, res.status(), conversationId, ms);
            throw new ProviderException("iyzico answered HTTP " + res.status());
        }
        JsonNode node;
        try {
            node = MAPPER.readTree(res.body() == null ? "" : res.body());
        } catch (RuntimeException e) {
            log.warn("iyzico {} {} status={} unreadable body conversationId={} {} ms", method, path, res.status(), conversationId, ms);
            throw new ProviderException("iyzico answered an unreadable body");
        }
        String status = text(node, "status");
        String errorCode = text(node, "errorCode");
        log.info("iyzico {} {} status={} result={} errorCode={} conversationId={} {} ms", method, path, res.status(), status,
                errorCode, conversationId, ms);
        if (throwOnFailure && !"success".equals(status)) {
            String message = text(node, "errorMessage");
            throw ProviderException.rejected(errorCode == null ? "UNKNOWN" : errorCode,
                    message == null ? "iyzico error" : message);
        }
        return node;
    }

    /** Text of a field or null when missing or JSON null. */
    public static String text(JsonNode node, String field) {
        JsonNode v = node == null ? null : node.get(field);
        return v == null || v.isNull() ? null : v.asString();
    }
}
