package com.waylo.paymentservice.provider;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PaymentProviderConfigTest {

    @Test
    void testProviderRefusedUnderProdProfile() {
        assertThatThrownBy(() -> PaymentProviderConfig.create("TEST", true))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("prod");
    }

    @Test
    void testProviderAllowedOutsideProd() {
        PaymentProvider p = PaymentProviderConfig.create("test", false);
        assertThat(p).isInstanceOf(TestPaymentProvider.class);
        assertThat(p.name()).isEqualTo("TEST");
    }

    @Test
    void unknownOrMissingProviderFailsStartup() {
        assertThatThrownBy(() -> PaymentProviderConfig.create("", false)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> PaymentProviderConfig.create("IYZICO", false)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void iyzicoNeedsBothKeysAndNamesOnlyTheVariable() {
        assertThatThrownBy(() -> PaymentProviderConfig.create("IYZICO", false,
                new com.waylo.paymentservice.provider.iyzico.IyzicoSettings("", "sandbox-secret-value", null, false, null)))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("IYZICO_API_KEY")
                .hasMessageNotContaining("sandbox-secret-value");
        assertThatThrownBy(() -> PaymentProviderConfig.create("IYZICO", false,
                new com.waylo.paymentservice.provider.iyzico.IyzicoSettings("sandbox-api-value", null, null, false, null)))
                .hasMessageContaining("IYZICO_SECRET_KEY").hasMessageNotContaining("sandbox-api-value");
    }

    @Test
    void iyzicoLiveKeyOrLiveUrlRefusedUnlessAllowed() {
        assertThatThrownBy(() -> PaymentProviderConfig.create("IYZICO", false,
                new com.waylo.paymentservice.provider.iyzico.IyzicoSettings("live-api", "live-secret", null, false, null)))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("allow-live")
                .hasMessageNotContaining("live-secret");
        assertThatThrownBy(() -> PaymentProviderConfig.create("IYZICO", false,
                new com.waylo.paymentservice.provider.iyzico.IyzicoSettings("sandbox-a", "sandbox-b", "https://api.iyzipay.com", false, null)))
                .hasMessageContaining("allow-live");
        PaymentProvider live = PaymentProviderConfig.create("IYZICO", true,
                new com.waylo.paymentservice.provider.iyzico.IyzicoSettings("live-api", "live-secret", "https://api.iyzipay.com", true, null));
        assertThat(live.name()).isEqualTo("IYZICO");
        assertThat(live.requiresPayoutAccount()).isTrue();
    }

    @Test
    void iyzicoSandboxStartsAndSettingsNeverPrintKeys() {
        var settings = new com.waylo.paymentservice.provider.iyzico.IyzicoSettings("sandbox-KEYXQ1", "sandbox-SECRETXQ2", null, false, null);
        assertThat(PaymentProviderConfig.create("iyzico", false, settings).name()).isEqualTo("IYZICO");
        assertThat(settings.toString()).doesNotContain("KEYXQ1").doesNotContain("SECRETXQ2");
    }

    @Test
    void testProviderTokens() {
        TestPaymentProvider p = new TestPaymentProvider();
        var req = (java.util.function.Function<String, PaymentProvider.AuthorizeRequest>) t -> new PaymentProvider.AuthorizeRequest(
                java.util.UUID.randomUUID(), java.util.UUID.randomUUID(), java.util.UUID.randomUUID(), new java.math.BigDecimal("10.00"),
                "TRY", t, "k", java.util.List.of());
        assertThat(p.authorize(req.apply("TEST_OK")).success()).isTrue();
        var declined = p.authorize(req.apply("TEST_DECLINE"));
        assertThat(declined.success()).isFalse();
        assertThat(declined.failureCode()).isEqualTo("CARD_DECLINED");
        assertThatThrownBy(() -> p.authorize(req.apply("4242"))).isInstanceOf(IllegalArgumentException.class);
    }
}
