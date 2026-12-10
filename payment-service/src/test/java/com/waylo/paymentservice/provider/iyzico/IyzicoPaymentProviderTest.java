package com.waylo.paymentservice.provider.iyzico;

import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.provider.ProviderException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Recorded iyzico JSON, no network (IYZICO-CONTRACT.md 7). */
class IyzicoPaymentProviderTest {

    record Call(String method, String url, Map<String, String> headers, String body) {}

    static final class Recorder implements IyzicoClient.Transport {
        final List<Call> calls = new ArrayList<>();
        final Deque<IyzicoClient.Response> answers = new ArrayDeque<>();

        Recorder answer(String json) { answers.add(new IyzicoClient.Response(200, json)); return this; }

        @Override
        public IyzicoClient.Response send(String method, String url, Map<String, String> headers, String body) {
            calls.add(new Call(method, url, headers, body));
            return answers.removeFirst();
        }
    }

    private static final IyzicoSettings SETTINGS = new IyzicoSettings("sandbox-k", "sandbox-s", null, false, null);
    private static final String OK = "{\"status\":\"success\",\"locale\":\"tr\"}";

    private static IyzicoPaymentProvider provider(Recorder r) {
        return new IyzicoPaymentProvider(new IyzicoClient(SETTINGS, r, () -> "123456789"));
    }

    private static PaymentProvider.SubMerchant ltd(UUID org) {
        return new PaymentProvider.SubMerchant(org, "LIMITED_OR_JOINT_STOCK_COMPANY", "Demo Turizm Ltd. Şti.", "Ayşe", "Yılmaz",
                "10000000146", "Kadıköy", "1234567890", "Moda Cad. 1, İstanbul", "a@b.co", "+905321234567",
                "TR330006100519786457841326");
    }

    @Test
    void requestsAreSignedWithIyzwsV2() {
        Recorder r = new Recorder().answer(OK);
        provider(r).releaseItem(new PaymentProvider.ReleaseRequest("p", "tx-1", "k", BigDecimal.TEN, BigDecimal.ONE, "TRY"));
        Call c = r.calls.get(0);
        assertThat(c.url()).isEqualTo("https://sandbox-api.iyzipay.com/payment/iyzipos/item/approve");
        assertThat(c.headers().get("x-iyzi-rnd")).isEqualTo("123456789");
        assertThat(c.headers().get("Authorization")).isEqualTo(
                IyzicoSignature.authorization("sandbox-k", "sandbox-s", "123456789", "/payment/iyzipos/item/approve", c.body()));
        assertThat(c.body()).contains("\"paymentTransactionId\":\"tx-1\"");
    }

    @Test
    void approveAlreadyApproved5064IsSuccess() {
        Recorder r = new Recorder().answer("{\"status\":\"failure\",\"errorCode\":\"5064\",\"errorMessage\":\"Onaylı\"}");
        provider(r).releaseItem(new PaymentProvider.ReleaseRequest("p", "tx-1", "k", BigDecimal.TEN, BigDecimal.ONE, "TRY"));
        assertThat(r.calls).hasSize(1);
    }

    @Test
    void otherFailuresBecomeProviderExceptionWithCode() {
        Recorder r = new Recorder().answer("{\"status\":\"failure\",\"errorCode\":\"5115\",\"errorMessage\":\"Hata\"}");
        assertThatThrownBy(() -> provider(r).releaseItem(
                new PaymentProvider.ReleaseRequest("p", "tx-1", "k", BigDecimal.TEN, BigDecimal.ONE, "TRY")))
                .isInstanceOfSatisfying(ProviderException.class, e -> {
                    assertThat(e.getCode()).isEqualTo("5115");
                    assertThat(e.getMessage()).isEqualTo("Hata");
                    assertThat(e.unavailable()).isFalse();
                });
    }

    @Test
    void serverErrorAndNetworkErrorAreUnavailable() {
        Recorder r = new Recorder();
        r.answers.add(new IyzicoClient.Response(502, "bad gateway"));
        assertThatThrownBy(() -> provider(r).cancel("pay-1"))
                .isInstanceOfSatisfying(ProviderException.class, e -> assertThat(e.unavailable()).isTrue());
        IyzicoPaymentProvider down = new IyzicoPaymentProvider(new IyzicoClient(SETTINGS, (m, u, h, b) -> {
            throw new IllegalStateException("connect timeout");
        }, () -> "1"));
        assertThatThrownBy(() -> down.cancel("pay-1"))
                .isInstanceOfSatisfying(ProviderException.class, e -> assertThat(e.unavailable()).isTrue());
    }

    @Test
    void zeroItemRefsNeverReachIyzico() {
        Recorder r = new Recorder();
        IyzicoPaymentProvider p = provider(r);
        p.releaseItem(new PaymentProvider.ReleaseRequest("p", "ZERO-ITEM-x", "k", BigDecimal.ZERO, BigDecimal.ZERO, "TRY"));
        p.refundItem(new PaymentProvider.RefundRequest("p", "ZERO-ITEM-x", BigDecimal.ONE, "TRY"));
        assertThat(r.calls).isEmpty();
    }

    @Test
    void checkoutRetrieveBodyCarriesTokenAndConversationId() {
        Recorder r = new Recorder().answer("{\"status\":\"success\",\"paymentStatus\":\"SUCCESS\"}");
        provider(r).retrieveCheckout("tok-9", "sess-9");
        assertThat(r.calls.get(0).url()).endsWith("/payment/iyzipos/checkoutform/auth/ecom/detail");
        assertThat(r.calls.get(0).body()).contains("\"token\":\"tok-9\"").contains("\"conversationId\":\"sess-9\"");
    }

    @Test
    void refundSendsPriceAndCurrency() {
        Recorder r = new Recorder().answer(OK);
        provider(r).refundItem(new PaymentProvider.RefundRequest("p", "tx-9", new BigDecimal("12.5"), "TRY"));
        assertThat(r.calls.get(0).url()).endsWith("/payment/refund");
        assertThat(r.calls.get(0).body()).contains("\"price\":\"12.50\"").contains("\"currency\":\"TRY\"");
    }

    @Test
    void subMerchantCreate() {
        UUID org = UUID.randomUUID();
        Recorder r = new Recorder().answer("{\"status\":\"success\",\"subMerchantKey\":\"smk-1\"}");
        assertThat(provider(r).upsertSubMerchant(ltd(org), null)).isEqualTo("smk-1");
        Call c = r.calls.get(0);
        assertThat(c.method()).isEqualTo("POST");
        assertThat(c.url()).endsWith("/onboarding/submerchant");
        assertThat(c.body()).contains("\"subMerchantExternalId\":\"" + org + "\"")
                .contains("\"subMerchantType\":\"LIMITED_OR_JOINT_STOCK_COMPANY\"")
                .contains("\"taxNumber\":\"1234567890\"").contains("\"identityNumber\":\"10000000146\"")
                .contains("\"legalCompanyTitle\"");
    }

    @Test
    void subMerchantExists2002IsReadByExternalIdAndUpdated() {
        UUID org = UUID.randomUUID();
        Recorder r = new Recorder()
                .answer("{\"status\":\"failure\",\"errorCode\":\"2002\",\"errorMessage\":\"Var\"}")
                .answer("{\"status\":\"success\",\"subMerchantKey\":\"smk-old\"}")
                .answer(OK);
        assertThat(provider(r).upsertSubMerchant(ltd(org), null)).isEqualTo("smk-old");
        assertThat(r.calls).extracting(Call::method).containsExactly("POST", "POST", "PUT");
        assertThat(r.calls.get(1).url()).endsWith("/onboarding/submerchant/detail");
        assertThat(r.calls.get(2).body()).contains("\"subMerchantKey\":\"smk-old\"").doesNotContain("subMerchantExternalId");
    }

    @Test
    void subMerchantUpdateWithKnownKey() {
        Recorder r = new Recorder().answer(OK);
        assertThat(provider(r).upsertSubMerchant(ltd(UUID.randomUUID()), "smk-2")).isEqualTo("smk-2");
        assertThat(r.calls.get(0).method()).isEqualTo("PUT");
    }

    @Test
    void personalSubMerchantSendsContactNotCompanyFields() {
        UUID org = UUID.randomUUID();
        Map<String, Object> b = IyzicoPaymentProvider.subMerchantBody(new PaymentProvider.SubMerchant(org, "PERSONAL", "Ayşe Yılmaz",
                "Ayşe", "Yılmaz", "10000000146", null, null, "Moda Cad. 1, İstanbul", "a@b.co", "+905321234567", null), null);
        assertThat(b).containsEntry("contactName", "Ayşe").containsEntry("contactSurname", "Yılmaz")
                .doesNotContainKeys("taxNumber", "legalCompanyTitle", "iban");
    }

    @Test
    void subMerchantToStringHidesSecrets() {
        assertThat(ltd(UUID.randomUUID()).toString()).doesNotContain("10000000146").doesNotContain("TR33").doesNotContain("1234567890");
    }
}
