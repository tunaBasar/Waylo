package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.CancellationPolicy;
import com.waylo.paymentservice.exception.BusinessRuleException;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;

import static com.waylo.paymentservice.service.CancellationEvaluator.Decision.FULL_REFUND;
import static com.waylo.paymentservice.service.CancellationEvaluator.Decision.NO_REFUND;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CancellationEvaluatorTest {

    private static final Instant NOW = Instant.parse("2026-11-02T09:00:00Z");
    private static final Instant TOMORROW = NOW.plus(Duration.ofDays(1));
    private static final Instant YESTERDAY = NOW.minus(Duration.ofDays(1));

    @Test
    void freeCancellationBeforeStartRefunds() {
        assertThat(CancellationEvaluator.decide(CancellationPolicy.FREE_CANCELLATION, null, TOMORROW, NOW)).isEqualTo(FULL_REFUND);
    }

    @Test
    void nullPolicyMeansFreeCancellation() {
        assertThat(CancellationEvaluator.decide(null, null, TOMORROW, NOW)).isEqualTo(FULL_REFUND);
    }

    /** DECISIONS-3112 8 with Paket Tur Sözleşmeleri Yönetmeliği m.16: a tour is FREE_UNTIL 30 days (720 h) at the least. */
    @Test
    void tourThirtyOneDaysBeforeIsAlwaysAFullRefund_twentyNineIsNot() {
        assertThat(CancellationEvaluator.decide(CancellationPolicy.FREE_UNTIL, 720, NOW.plus(Duration.ofDays(31)), NOW)).isEqualTo(FULL_REFUND);
        assertThat(CancellationEvaluator.decide(CancellationPolicy.FREE_UNTIL, 720, NOW.plus(Duration.ofDays(29)), NOW)).isEqualTo(NO_REFUND);
        // an agency that grants more (7 days) still refunds 31 days before
        assertThat(CancellationEvaluator.decide(CancellationPolicy.FREE_UNTIL, 168, NOW.plus(Duration.ofDays(31)), NOW)).isEqualTo(FULL_REFUND);
        // calendar days (package-booking applyTour: 29 * 24 + 8 for an 08:00 departure, Istanbul +03)
        Instant start = Instant.parse("2027-06-10T05:00:00Z");
        assertThat(CancellationEvaluator.decide(CancellationPolicy.FREE_UNTIL, 29 * 24 + 8, start, Instant.parse("2027-05-11T20:59:00Z"))).isEqualTo(FULL_REFUND);
        assertThat(CancellationEvaluator.decide(CancellationPolicy.FREE_UNTIL, 29 * 24 + 8, start, Instant.parse("2027-05-11T21:01:00Z"))).isEqualTo(NO_REFUND);
    }

    @Test
    void nonRefundableNeverRefunds() {
        assertThat(CancellationEvaluator.decide(CancellationPolicy.NON_REFUNDABLE, null, TOMORROW, NOW)).isEqualTo(NO_REFUND);
    }

    @Test
    void freeUntilRefundsBeforeDeadlineOnly() {
        assertThat(CancellationEvaluator.decide(CancellationPolicy.FREE_UNTIL, 12, TOMORROW, NOW)).isEqualTo(FULL_REFUND);
        assertThat(CancellationEvaluator.decide(CancellationPolicy.FREE_UNTIL, 48, TOMORROW, NOW)).isEqualTo(NO_REFUND);
    }

    @Test
    void freeUntilWithoutHoursIsRejected() {
        assertThatThrownBy(() -> CancellationEvaluator.decide(CancellationPolicy.FREE_UNTIL, null, TOMORROW, NOW))
                .isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void nothingIsRefundableOnceTheServiceHasStarted() {
        // Gap between service start and the no-show job: a FREE_CANCELLATION item must not be refundable any more.
        assertThat(CancellationEvaluator.decide(CancellationPolicy.FREE_CANCELLATION, null, YESTERDAY, NOW)).isEqualTo(NO_REFUND);
        assertThat(CancellationEvaluator.decide(CancellationPolicy.FREE_CANCELLATION, null, NOW, NOW)).isEqualTo(NO_REFUND);
        assertThat(CancellationEvaluator.decide(CancellationPolicy.FREE_UNTIL, 0, YESTERDAY, NOW)).isEqualTo(NO_REFUND);
    }

    @Test
    void unknownServiceStartFallsBackToPolicy() {
        assertThat(CancellationEvaluator.decide(CancellationPolicy.FREE_CANCELLATION, null, null, NOW)).isEqualTo(FULL_REFUND);
    }
}
