package com.waylo.authservice.service.google;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.math.BigInteger;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.spec.RSAPublicKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

/**
 * Fetches Google's JWKS and caches the keys. A known key id is served from the cache for up to six hours; an unknown key
 * id triggers at most one refresh per minute (key rotation), so a flood of forged key ids cannot hammer Google.
 */
@Component
public class HttpGoogleKeyProvider implements GoogleKeyProvider {

    private static final Logger log = LoggerFactory.getLogger(HttpGoogleKeyProvider.class);
    private static final Duration MAX_AGE = Duration.ofHours(6);
    private static final Duration MIN_REFRESH_GAP = Duration.ofMinutes(1);

    private final String jwksUrl;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
    private final ObjectMapper mapper = new ObjectMapper();

    private Map<String, PublicKey> keys = Map.of();
    private Instant fetchedAt = Instant.EPOCH;

    public HttpGoogleKeyProvider(@Value("${waylo.auth.google.jwks-url:https://www.googleapis.com/oauth2/v3/certs}") String jwksUrl) {
        this.jwksUrl = jwksUrl;
    }

    @Override
    public synchronized PublicKey key(String keyId) {
        if (keyId == null || keyId.isBlank()) return null;
        Instant now = Instant.now();
        PublicKey cached = keys.get(keyId);
        if (cached != null && Duration.between(fetchedAt, now).compareTo(MAX_AGE) < 0) return cached;
        if (Duration.between(fetchedAt, now).compareTo(MIN_REFRESH_GAP) >= 0) refresh(now);
        return keys.get(keyId);
    }

    private void refresh(Instant now) {
        try {
            HttpResponse<String> res = http.send(HttpRequest.newBuilder(URI.create(jwksUrl)).timeout(Duration.ofSeconds(5)).GET().build(),
                    HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() != 200) {
                log.warn("Google JWKS answered {}", res.statusCode());
                fetchedAt = now; // back off for a minute
                return;
            }
            Map<String, PublicKey> fresh = new HashMap<>();
            for (JsonNode k : mapper.readTree(res.body()).path("keys")) {
                if (!"RSA".equals(k.path("kty").asText())) continue;
                BigInteger n = new BigInteger(1, Base64.getUrlDecoder().decode(k.path("n").asText()));
                BigInteger e = new BigInteger(1, Base64.getUrlDecoder().decode(k.path("e").asText()));
                fresh.put(k.path("kid").asText(), KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(n, e)));
            }
            if (!fresh.isEmpty()) keys = fresh;
            fetchedAt = now;
        } catch (Exception ex) {
            log.warn("Google JWKS fetch failed: {}", ex.getMessage());
            fetchedAt = now;
        }
    }
}
