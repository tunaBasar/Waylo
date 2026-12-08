package com.waylo.paymentservice.service;

import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.provider.iyzico.IyzicoClient;
import com.waylo.paymentservice.provider.iyzico.IyzicoPaymentProvider;
import com.waylo.paymentservice.provider.iyzico.IyzicoSettings;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/** IYZICO-CONTRACT.md 4.3-4.5 with recorded iyzico JSON (no network). */
class IyzicoAfterPaymentTest {

    private final List<String> paths = new ArrayList<>();
    private final List<String> bodies = new ArrayList<>();
    private final Deque<String> answers = new ArrayDeque<>();

    private IyzicoPaymentProvider iyzico(String platformKey) {
        IyzicoClient client = new IyzicoClient(new IyzicoSettings("sandbox-k", "sandbox-s", null, false, null), (m, url, h, body) -> {
            paths.add(m + " " + url.substring("https://sandbox-api.iyzipay.com".length()));
            bodies.add(body);
            return new IyzicoClient.Response(200, answers.removeFirst());
        }, () -> "1");
        return new IyzicoPaymentProvider(client, () -> platformKey);
    }

    private static final String OK = "{\"status\":\"success\"}";

    @Test
    void refundAfterReleaseDisapprovesThenRefunds() {
        answers.add(OK);
        answers.add(OK);
        boolean done = ReleasedRefunds.refund(iyzico(null), new PaymentProvider.RefundRequest("p", "ptx-1", new BigDecimal("100.00"), "TRY"));
        assertThat(done).isTrue();
        assertThat(paths).containsExactly("POST /payment/iyzipos/item/disapprove", "POST /payment/refund");
    }

    @Test
    void refusedRefundAfterReleaseNeedsAnAdmin() {
        answers.add("{\"status\":\"failure\",\"errorCode\":\"5106\",\"errorMessage\":\"Para aktar\u0131ld\u0131\"}");
        boolean done = ReleasedRefunds.refund(iyzico(null), new PaymentProvider.RefundRequest("p", "ptx-1", new BigDecimal("100.00"), "TRY"));
        assertThat(done).isFalse();
        assertThat(paths).containsExactly("POST /payment/iyzipos/item/disapprove");
    }

    @Test
    void openTicketMovesTheItemToWaylosOwnSubMerchantThenApproves() {
        answers.add(OK);
        answers.add(OK);
        iyzico("smk-waylo").releaseItem(new PaymentProvider.ReleaseRequest("p", "ptx-9", PaymentProvider.PLATFORM_SUB_MERCHANT,
                BigDecimal.ZERO.setScale(2), new BigDecimal("400.00"), "TRY"));
        assertThat(paths).containsExactly("PUT /payment/item", "POST /payment/iyzipos/item/approve");
        assertThat(bodies.get(0)).contains("\"subMerchantKey\":\"smk-waylo\"").contains("\"subMerchantPrice\":\"380.00\"");
    }

    @Test
    void cancelSameDayElseRefundEveryItem() {
        PaymentProvider p = mock(PaymentProvider.class);
        Instant paid = Instant.parse("2026-12-08T10:00:00Z");
        List<PaymentProvider.RefundRequest> items = List.of(
                new PaymentProvider.RefundRequest("pay", "a", BigDecimal.TEN, "TRY"),
                new PaymentProvider.RefundRequest("pay", "b", BigDecimal.ONE, "TRY"));
        PaymentVoids.voidPayment(p, "pay", paid, items, Clock.fixed(Instant.parse("2026-12-08T20:59:00Z"), ZoneOffset.UTC));
        verify(p).cancel("pay");
        verify(p, never()).refundItem(any());
        PaymentProvider q = mock(PaymentProvider.class);
        // 2026-12-09 00:01 Turkey time: after midnight
        PaymentVoids.voidPayment(q, "pay", paid, items, Clock.fixed(Instant.parse("2026-12-08T21:01:00Z"), ZoneOffset.UTC));
        verify(q, never()).cancel(any());
        verify(q, times(2)).refundItem(any());
    }
}
