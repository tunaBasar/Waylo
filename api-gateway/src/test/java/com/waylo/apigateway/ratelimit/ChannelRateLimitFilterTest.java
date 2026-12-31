package com.waylo.apigateway.ratelimit;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import java.net.InetSocketAddress;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ChannelRateLimitFilterTest {

    private static final String KEY_A = "wlc_0123456789abcdef_" + "A".repeat(43);
    private static final String KEY_B = "wlc_fedcba9876543210_" + "B".repeat(43);

    private final Map<String, Integer> counters = new HashMap<>();
    private final List<String> redisKeys = new ArrayList<>();
    private final AtomicInteger passed = new AtomicInteger();
    private final GatewayFilterChain chain = ex -> { passed.incrementAndGet(); return Mono.empty(); };

    @SuppressWarnings("unchecked")
    private ChannelRateLimitFilter filter(int limit) {
        ReactiveStringRedisTemplate redis = mock(ReactiveStringRedisTemplate.class);
        when(redis.execute(any(org.springframework.data.redis.core.script.RedisScript.class), anyList(), anyList()))
                .thenAnswer(inv -> {
                    String key = ((List<String>) inv.getArgument(1)).get(0);
                    redisKeys.add(key);
                    int c = counters.merge(key, 1, Integer::sum);
                    return Flux.just(c > limit ? 30L : 0L);
                });
        return new ChannelRateLimitFilter(redis, new ObjectMapper(), limit);
    }

    private MockServerWebExchange get(String key) {
        var b = MockServerHttpRequest.get("/api/channel/v1/hotels").remoteAddress(new InetSocketAddress("10.0.0.1", 1));
        if (key != null) b.header("X-Api-Key", key);
        return MockServerWebExchange.from(b);
    }

    @Test
    void limitsPerKeyAndNeverUsesTheSecretPart() {
        ChannelRateLimitFilter f = filter(2);
        f.filter(get(KEY_A), chain).block();
        f.filter(get(KEY_A), chain).block();
        var third = get(KEY_A);
        f.filter(third, chain).block();
        assertThat(third.getResponse().getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(third.getResponse().getHeaders().getFirst("Retry-After")).isEqualTo("30");
        f.filter(get(KEY_B), chain).block(); // another key has its own window
        assertThat(passed.get()).isEqualTo(3);
        assertThat(redisKeys).allSatisfy(k -> assertThat(k).doesNotContain("AAAA").doesNotContain("BBBB"));
        assertThat(redisKeys.get(0)).isEqualTo("waylo:rl:channel:key:wlc_0123456789abcdef");
    }

    @Test
    void malformedKeyFallsBackToIpAndOtherPathsAreUntouched() {
        ChannelRateLimitFilter f = filter(1);
        f.filter(get("not-a-key"), chain).block();
        assertThat(redisKeys.get(0)).isEqualTo("waylo:rl:channel:ip:10.0.0.1");
        var other = MockServerWebExchange.from(MockServerHttpRequest.get("/api/hotels").build());
        f.filter(other, chain).block();
        assertThat(redisKeys).hasSize(1);
    }
}
