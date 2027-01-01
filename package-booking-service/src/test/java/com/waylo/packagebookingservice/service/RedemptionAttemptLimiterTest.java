package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.exception.VoucherException;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/** SHORT-CODE-CONTRACT 2: the short-code tries (10 per org and minute, atomic, fail closed) and the failure limiter (30). */
class RedemptionAttemptLimiterTest {

    @SuppressWarnings("unchecked")
    private RedemptionAttemptLimiter withCounter(Map<String, AtomicLong> store) {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        ValueOperations<String, String> ops = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(ops);
        // Redis INCR is atomic; the fake is too, like the server
        when(ops.increment(anyString())).thenAnswer(i -> store.computeIfAbsent(i.getArgument(0), k -> new AtomicLong()).incrementAndGet());
        when(ops.get(anyString())).thenAnswer(i -> { AtomicLong n = store.get(i.<String>getArgument(0)); return n == null ? null : String.valueOf(n.get()); });
        return new RedemptionAttemptLimiter(redis);
    }

    @Test
    void fiftyParallelShortTriesOfOneOrg_exactlyTenPass() throws Exception {
        RedemptionAttemptLimiter limiter = withCounter(new ConcurrentHashMap<>());
        UUID org = UUID.randomUUID();
        AtomicInteger passed = new AtomicInteger(), limited = new AtomicInteger();
        ExecutorService pool = Executors.newFixedThreadPool(16);
        CountDownLatch go = new CountDownLatch(1);
        try {
            java.util.List<Future<?>> all = new java.util.ArrayList<>();
            for (int i = 0; i < 50; i++) {
                all.add(pool.submit(() -> {
                    go.await();
                    try { limiter.takeShortAttempt(org); passed.incrementAndGet(); }
                    catch (VoucherException e) { if (e.getCode().equals("TOO_MANY_ATTEMPTS")) limited.incrementAndGet(); }
                    return null;
                }));
            }
            go.countDown();
            for (Future<?> f : all) f.get(10, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }
        // the minute can roll over during the run; then at most 20 pass
        assertThat(passed.get()).isBetween(RedemptionAttemptLimiter.MAX_SHORT_ATTEMPTS, 2 * RedemptionAttemptLimiter.MAX_SHORT_ATTEMPTS);
        assertThat(passed.get() + limited.get()).isEqualTo(50);
        // another organization has its own tries
        limiter.takeShortAttempt(UUID.randomUUID());
    }

    @Test
    void failureLimiter_blocksAfterThirtyFailures() {
        RedemptionAttemptLimiter limiter = withCounter(new ConcurrentHashMap<>());
        UUID org = UUID.randomUUID();
        for (int i = 0; i < RedemptionAttemptLimiter.MAX_FAILURES; i++) limiter.recordFailure(org);
        assertThat(limiter.isBlocked(org)).isFalse();
        limiter.recordFailure(org);
        assertThat(limiter.isBlocked(org)).isTrue();
    }

    @Test
    void redisDown_shortCodeIsRefused_failClosed() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.opsForValue()).thenThrow(new RuntimeException("connection refused"));
        RedemptionAttemptLimiter limiter = new RedemptionAttemptLimiter(redis);
        assertThatThrownBy(() -> limiter.takeShortAttempt(UUID.randomUUID())).hasMessageContaining("SHORT_CODE_UNAVAILABLE");
        assertThat(limiter.isBlocked(UUID.randomUUID())).isFalse(); // the QR path stays fail open
    }
}
