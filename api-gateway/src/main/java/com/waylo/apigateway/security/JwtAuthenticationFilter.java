package com.waylo.apigateway.security;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Claims;
import org.springframework.core.Ordered;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import reactor.core.publisher.Mono;

import java.util.List;
import java.util.Map;
import java.util.Optional;

@Component
public class JwtAuthenticationFilter implements GlobalFilter, Ordered {

    private static final String AUTHORIZATION_HEADER = "Authorization";
    private static final String BEARER_PREFIX = "Bearer ";
    private static final List<String> SPOOFED_HEADERS = List.of(
            "X-User-Id", "X-User-Email", "X-User-Role", "X-Internal-Token", "X-Service-Token"
    );

    private final JwtVerifier jwtVerifier;
    private final ObjectMapper objectMapper;

    public JwtAuthenticationFilter(JwtVerifier jwtVerifier, ObjectMapper objectMapper) {
        this.jwtVerifier = jwtVerifier;
        this.objectMapper = objectMapper;
    }

    @Override
    public int getOrder() {
        return -100;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        ServerHttpRequest request = exchange.getRequest();
        String rawPath = request.getURI().getRawPath();
        String decodedPath = request.getURI().getPath();
        String method = request.getMethod().name();

        // Strip spoofed identity headers from all requests
        ServerHttpRequest mutatedRequest = request.mutate().headers(headers -> {
            SPOOFED_HEADERS.forEach(headers::remove);
        }).build();

        // Reject path traversal attacks
        if (hasPathTraversal(rawPath, decodedPath)) {
            return badRequestResponse(exchange);
        }

        // Public paths: no token required by default
        if (isPublicRequest(method, decodedPath)) {
            // For public GETs on catalog browse paths (hotels, flights, airports), check if a valid token is present.
            // If so, forward identity from the token; otherwise proceed anonymous.
            if ("GET".equalsIgnoreCase(method) && isPublicCatalogBrowsePath(decodedPath)) {
                return processPublicGetWithOptionalIdentity(exchange, chain, mutatedRequest);
            }
            // Other public paths (auth endpoints, actuator, OPTIONS): forward without identity
            return chain.filter(exchange.mutate().request(mutatedRequest).build());
        }

        // Require Authorization header
        String authHeader = request.getHeaders().getFirst(AUTHORIZATION_HEADER);
        if (authHeader == null || !authHeader.startsWith(BEARER_PREFIX)) {
            return unauthorizedResponse(exchange);
        }

        String token = authHeader.substring(BEARER_PREFIX.length());

        // BUG 1 FIX: Verify synchronously, no Mono.fromCallable, no onErrorResume
        Optional<Claims> claims = jwtVerifier.verifyAccessToken(token);
        if (claims.isEmpty()) {
            return unauthorizedResponse(exchange);
        }

        Claims c = claims.get();
        ServerHttpRequest verifiedRequest = withIdentity(mutatedRequest, c);
        return chain.filter(exchange.mutate().request(verifiedRequest).build());
    }

    /**
     * For public GET catalog browse paths (hotels, flights, airports): check for a valid Bearer token.
     * If present and valid, forward with identity headers from the token.
     * If absent or invalid, forward anonymous (stripped headers).
     */
    private Mono<Void> processPublicGetWithOptionalIdentity(
            ServerWebExchange exchange,
            GatewayFilterChain chain,
            ServerHttpRequest mutatedRequest) {

        String authHeader = exchange.getRequest().getHeaders().getFirst(AUTHORIZATION_HEADER);
        if (authHeader == null || !authHeader.startsWith(BEARER_PREFIX)) {
            // No valid token: proceed anonymous
            return chain.filter(exchange.mutate().request(mutatedRequest).build());
        }

        String token = authHeader.substring(BEARER_PREFIX.length());

        // BUG 1 FIX: Verify synchronously, no Mono.fromCallable, no onErrorResume
        Optional<Claims> claims = jwtVerifier.verifyAccessToken(token);
        if (claims.isEmpty()) {
            // Invalid token: proceed anonymous (not 401, since path is public)
            return chain.filter(exchange.mutate().request(mutatedRequest).build());
        }

        Claims c = claims.get();
        ServerHttpRequest identityRequest = withIdentity(mutatedRequest, c);
        return chain.filter(exchange.mutate().request(identityRequest).build());
    }

    /**
     * Check if the path is a public catalog browse path.
     * Covers /api/hotels, /api/flights, /api/airports, /api/seat-inventory, /api/car-branches and /api/car-offers (plus /city and /unavailable).
     * Uses exact segment matching (equals prefix or starts with prefix + "/").
     */
    private boolean isPublicCatalogBrowsePath(String path) {
        // Hotels (existing behavior)
        if (path.equals("/api/hotels") || path.startsWith("/api/hotels/")) {
            return true;
        }
        // Flights (new)
        if (path.equals("/api/flights") || path.startsWith("/api/flights/")) {
            return true;
        }
        // Airports (new)
        if (path.equals("/api/airports") || path.startsWith("/api/airports/")) {
            return true;
        }
        // Seat inventory (new)
        if (path.equals("/api/seat-inventory") || path.startsWith("/api/seat-inventory/")) {
            return true;
        }
        // Flight offers (search and re-price). Orders stay authenticated.
        if (path.equals("/api/flight-offers") || path.startsWith("/api/flight-offers/")) {
            return true;
        }
        // Flight place search for the from/to fields (DUFFEL-ADAPTER-CONTRACT.md 2.6)
        if (path.equals("/api/flight-places") || path.equals("/api/place-aliases")) {
            return true;
        }
        // TCMB display rates for "yaklaşık € 65" (DECISIONS-3112-CONTRACT 9.2): public, no customer data.
        if (path.equals("/api/fx-rates")) {
            return true;
        }
        // Car rental catalog (sellable branches and offers)
        if (path.equals("/api/car-branches") || path.matches("/api/car-branches/[^/]+(/returns)?") || path.equals("/api/car-offers") || path.equals("/api/car-offers/city") || path.equals("/api/car-offers/unavailable") || path.equals("/api/car-offers/pet-rule")
                || path.equals("/api/car-settings")) {
            return true;
        }
        // General commission rate per business type and payout day for /isletme (DECISIONS-3112-CONTRACT.md 10.2)
        if (path.equals("/api/public/commission-rates")) {
            return true;
        }
        // Bus catalog (terminals, trip search, seat map). Bookings stay authenticated.
        if (path.equals("/api/bus-terminals") || path.equals("/api/bus-sales-status") || path.equals("/api/bus-trips")
                || path.equals("/api/bus-trips/calendar") || path.equals("/api/bus-trips/pet-rule")
                || (path.startsWith("/api/bus-trips/") && path.endsWith("/seats"))) {
            return true;
        }
        // Platform cancellation rules per vertical (USER-DECISIONS-0812 1.4): static configuration, no customer data.
        if (path.equals("/api/cancellation-policies")) {
            return true;
        }
        // Platform service fee shown before booking (FLIGHT-AGENT-CONTRACT.md 1.2): static configuration, no customer data.
        if (path.equals("/api/service-fees/FLIGHT")) {
            return true;
        }
        // Curated packages (D118): published list and one published package. Partner/admin paths stay authenticated.
        if (path.equals("/api/curated-packages")
                || (path.startsWith("/api/curated-packages/") && path.indexOf('/', "/api/curated-packages/".length()) < 0
                    && path.length() > "/api/curated-packages/".length())) {
            return true;
        }
        // Trip ideas (D141): public prices for dates and a party, no customer data; rate limited in AuthRateLimitFilter.
        if (path.equals("/api/trip-ideas")) {
            return true;
        }
        // Support channel capabilities (RM-36): static, public, no customer data. Support cases stay authenticated.
        if (path.equals("/api/support/capabilities")) {
            return true;
        }
        // Tours (DECISIONS-3112 8.3): published list, one published tour and its approved photos. Partner/admin stay authenticated.
        if (path.equals("/api/tours") || path.matches("/api/tours/[^/]+") || path.matches("/api/tours/[^/]+/photos/[^/]+")) {
            return true;
        }
        return false;
    }

    /**
     * Build a request with verified identity headers from claims.
     * Only adds headers for non-null claim values (handles tokens without email/role).
     */
    private ServerHttpRequest withIdentity(ServerHttpRequest request, Claims claims) {
        ServerHttpRequest.Builder builder = request.mutate();
        String subject = claims.getSubject();
        if (subject != null) {
            builder.header("X-User-Id", subject);
        }
        String email = claims.get("email", String.class);
        if (email != null) {
            builder.header("X-User-Email", email);
        }
        String role = claims.get("role", String.class);
        if (role != null) {
            builder.header("X-User-Role", role);
        }
        return builder.build();
    }

    private boolean hasPathTraversal(String rawPath, String decodedPath) {
        String checkLower = null;
        if (rawPath != null) {
            checkLower = rawPath.toLowerCase();
        }
        String decodedLower = null;
        if (decodedPath != null) {
            decodedLower = decodedPath.toLowerCase();
        }

        String[] traversalPatterns = {"..", "//", ";", "%2e", "%2f", "%5c", "\\", "%00"};
        for (String pattern : traversalPatterns) {
            if (checkLower != null && checkLower.contains(pattern)) {
                return true;
            }
            if (decodedLower != null && decodedLower.contains(pattern)) {
                return true;
            }
        }
        return false;
    }

    private boolean isPublicRequest(String method, String path) {
        // OPTIONS requests are always public
        if ("OPTIONS".equalsIgnoreCase(method)) {
            return true;
        }
        // Auth endpoints
        if (path.startsWith("/api/auth/")) {
            return true;
        }
        // Actuator health
        if ("/actuator/health".equals(path)) {
            return true;
        }
        // Public catalog browse (GET only, exact segment match)
        if ("GET".equalsIgnoreCase(method) && isPublicCatalogBrowsePath(path)) {
            return true;
        }
        // IYZICO-CONTRACT.md 3.1 and 3.7: the hosted payment callback (form POST of the customer's browser, carries only the
        // provider token; the result is read from the provider) and the TEST hosted mode's page (404 in every other mode)
        if ("POST".equalsIgnoreCase(method) && "/api/payments/hosted/callback".equals(path)) {
            return true;
        }
        if ("GET".equalsIgnoreCase(method) && path.startsWith("/api/payments/test-checkout/")) {
            return true;
        }
        // D123 4.4: the channel API is authenticated by its X-Api-Key in the hotel service, never by a user token, so it
        // is forwarded without identity (the spoofed identity headers are already stripped above)
        if (path.startsWith("/api/channel/v1/")) {
            return true;
        }
        return false;
    }

    private Mono<Void> unauthorizedResponse(ServerWebExchange exchange) {
        org.springframework.http.server.reactive.ServerHttpResponse response = exchange.getResponse();
        response.setStatusCode(HttpStatus.UNAUTHORIZED);
        response.getHeaders().setContentType(MediaType.APPLICATION_JSON);

        try {
            byte[] bytes = objectMapper.writeValueAsBytes(Map.of(
                    "status", 401,
                    "error", "UNAUTHORIZED",
                    "message", "Missing or invalid access token"
            ));
            return response.writeWith(
                    Mono.just(response.bufferFactory().wrap(bytes))
            );
        } catch (JsonProcessingException e) {
            return response.setComplete();
        }
    }

    private Mono<Void> badRequestResponse(ServerWebExchange exchange) {
        org.springframework.http.server.reactive.ServerHttpResponse response = exchange.getResponse();
        response.setStatusCode(HttpStatus.BAD_REQUEST);
        response.getHeaders().setContentType(MediaType.APPLICATION_JSON);

        try {
            byte[] bytes = objectMapper.writeValueAsBytes(Map.of(
                    "status", 400,
                    "error", "BAD_REQUEST",
                    "message", "Invalid request path"
            ));
            return response.writeWith(
                    Mono.just(response.bufferFactory().wrap(bytes))
            );
        } catch (JsonProcessingException e) {
            return response.setComplete();
        }
    }
}
