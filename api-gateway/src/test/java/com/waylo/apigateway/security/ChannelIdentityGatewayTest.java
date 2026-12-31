package com.waylo.apigateway.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.Test;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.http.HttpHeaders;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Date;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

/** D123 4.4: a channel request carries only its key; no identity header and no user token identity reach the service. */
class ChannelIdentityGatewayTest {

    private static final String SECRET = Base64.getEncoder().encodeToString(
            (UUID.randomUUID() + "" + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8));
    private static final String KEY = "wlc_0123456789abcdef_" + "A".repeat(43);

    private static String adminToken() {
        return Jwts.builder().subject("admin-1").claim("role", "ADMIN").claim("typ", "access").issuer("waylo-auth")
                .issuedAt(new Date()).expiration(new Date(System.currentTimeMillis() + 3600_000))
                .signWith(Keys.hmacShaKeyFor(Base64.getDecoder().decode(SECRET))).compact();
    }

    @Test
    void channelRequestIsForwardedWithoutAnyIdentityEvenWithSpoofedHeadersAndAToken() {
        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(new JwtVerifier(SECRET), new ObjectMapper());
        for (String method : new String[]{"GET", "PUT"}) {
            AtomicReference<ServerHttpRequest> forwarded = new AtomicReference<>();
            GatewayFilterChain chain = ex -> { forwarded.set(ex.getRequest()); return Mono.empty(); };
            var b = "GET".equals(method)
                    ? MockServerHttpRequest.get("/api/channel/v1/hotels")
                    : MockServerHttpRequest.put("/api/channel/v1/hotels/" + UUID.randomUUID() + "/availability");
            var exchange = MockServerWebExchange.from(b
                    .header("X-Api-Key", KEY)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken())
                    .header("X-User-Id", UUID.randomUUID().toString())
                    .header("X-User-Role", "ADMIN")
                    .header("X-User-Email", "x@example.com")
                    .header("X-Internal-Token", "spoofed")
                    .header("X-Service-Token", "spoofed")
                    .build());
            filter.filter(exchange, chain).block();
            ServerHttpRequest r = forwarded.get();
            assertThat(r).as(method).isNotNull();
            assertThat(r.getHeaders().getFirst("X-Api-Key")).isEqualTo(KEY);
            for (String h : new String[]{"X-User-Id", "X-User-Role", "X-User-Email", "X-Internal-Token", "X-Service-Token"}) {
                assertThat(r.getHeaders().getFirst(h)).as(method + " " + h).isNull();
            }
        }
    }

    @Test
    void otherPartnerPathsStillNeedAToken() {
        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(new JwtVerifier(SECRET), new ObjectMapper());
        var exchange = MockServerWebExchange.from(MockServerHttpRequest
                .get("/api/partner/organizations/" + UUID.randomUUID() + "/channel-keys").header("X-Api-Key", KEY).build());
        AtomicReference<ServerHttpRequest> forwarded = new AtomicReference<>();
        filter.filter(exchange, ex -> { forwarded.set(ex.getRequest()); return Mono.empty(); }).block();
        assertThat(forwarded.get()).isNull();
        assertThat(exchange.getResponse().getStatusCode().value()).isEqualTo(401);
    }
}
