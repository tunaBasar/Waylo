package com.waylo.apigateway.ratelimit;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.net.InetSocketAddress;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Pattern;

/**
 * D123 4.4: fixed window (60 s) rate limit of the channel API, per API key. Only the public key prefix is used as the
 * Redis key, never the secret part, and nothing of the key is logged. Requests without a well formed key are limited
 * per client IP. Fails open when Redis is down, like {@link AuthRateLimitFilter}.
 */
@Component
public class ChannelRateLimitFilter implements GlobalFilter, Ordered {

    private static final Logger log = LoggerFactory.getLogger(ChannelRateLimitFilter.class);
    private static final Pattern KEY = Pattern.compile("^(wlc_[0-9a-f]{16})_[A-Za-z0-9_-]{43}$");
    private static final int WINDOW_SECONDS = 60;

    private final ReactiveStringRedisTemplate redis;
    private final ObjectMapper objectMapper;
    private final int perMinute;
    private final AtomicLong lastWarn = new AtomicLong(0);

    public ChannelRateLimitFilter(ReactiveStringRedisTemplate redis, ObjectMapper objectMapper,
                                  @Value("${waylo.gateway.channel-per-minute:120}") int perMinute) {
        this.redis = redis;
        this.objectMapper = objectMapper;
        this.perMinute = perMinute;
    }

    @Override
    public int getOrder() {
        return -150;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        String path = exchange.getRequest().getURI().getPath();
        if (perMinute <= 0 || !path.startsWith("/api/channel/")) {
            return chain.filter(exchange);
        }
        String key = "waylo:rl:channel:" + subject(exchange);
        return redis.execute(AuthRateLimitFilter.SCRIPT, List.of(key), List.of(String.valueOf(perMinute), String.valueOf(WINDOW_SECONDS)))
                .next()
                .defaultIfEmpty(0L)
                .onErrorResume(e -> {
                    long now = System.currentTimeMillis();
                    long prev = lastWarn.get();
                    if (now - prev >= 60_000 && lastWarn.compareAndSet(prev, now)) {
                        log.warn("Channel rate limiting unavailable (Redis error), failing open: {}", e.getClass().getSimpleName());
                    }
                    return Mono.just(0L);
                })
                .flatMap(retryAfter -> retryAfter > 0 ? tooMany(exchange, retryAfter) : chain.filter(exchange));
    }

    /** "key:wlc_0123..." for a well formed key, "ip:1.2.3.4" otherwise. */
    static String subject(ServerWebExchange exchange) {
        String raw = exchange.getRequest().getHeaders().getFirst("X-Api-Key");
        if (raw != null) {
            var m = KEY.matcher(raw.strip());
            if (m.matches()) {
                return "key:" + m.group(1);
            }
        }
        InetSocketAddress remote = exchange.getRequest().getRemoteAddress();
        String ip = remote == null ? "unknown" : remote.getAddress() != null ? remote.getAddress().getHostAddress() : remote.getHostString();
        return "ip:" + ip;
    }

    private Mono<Void> tooMany(ServerWebExchange exchange, long retryAfter) {
        ServerHttpResponse response = exchange.getResponse();
        response.setStatusCode(HttpStatus.TOO_MANY_REQUESTS);
        response.getHeaders().setContentType(MediaType.APPLICATION_JSON);
        response.getHeaders().set("Retry-After", String.valueOf(retryAfter));
        try {
            byte[] bytes = objectMapper.writeValueAsBytes(Map.of("error", Map.of(
                    "code", "RATE_LIMITED",
                    "message", "Too many requests for this key, retry after " + retryAfter + " seconds")));
            return response.writeWith(Mono.just(response.bufferFactory().wrap(bytes)));
        } catch (Exception e) {
            return response.setComplete();
        }
    }
}
