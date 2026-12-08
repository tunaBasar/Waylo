package com.waylo.paymentservice.service;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** IYZICO-CONTRACT.md 2.2. */
class PayoutProfileRulesTest {

    @Test
    void tckn() {
        assertThat(PayoutProfileRules.validTckn("10000000146")).isTrue();
        assertThat(PayoutProfileRules.validTckn("10000000147")).isFalse();
        assertThat(PayoutProfileRules.validTckn("00000000146")).isFalse();
        assertThat(PayoutProfileRules.validTckn("1000000014")).isFalse();
        assertThat(PayoutProfileRules.validTckn(null)).isFalse();
    }

    @Test
    void vkn() {
        assertThat(PayoutProfileRules.validVkn("1234567890")).isTrue();
        assertThat(PayoutProfileRules.validVkn("4840847211")).isTrue();
        assertThat(PayoutProfileRules.validVkn("1234567891")).isFalse();
        assertThat(PayoutProfileRules.validVkn("123456789")).isFalse();
        assertThat(PayoutProfileRules.validVkn("12345678AB")).isFalse();
    }

    @Test
    void gsmIsNormalisedToE164WithTurkeyDefault() {
        assertThat(PayoutProfileRules.normalizeGsm("0532 123 45 67")).isEqualTo("+905321234567");
        assertThat(PayoutProfileRules.normalizeGsm("532 123 45 67")).isEqualTo("+905321234567");
        assertThat(PayoutProfileRules.normalizeGsm("+905321234567")).isEqualTo("+905321234567");
        assertThat(PayoutProfileRules.normalizeGsm("0049 151 2345678")).isEqualTo("+491512345678");
        assertThat(PayoutProfileRules.normalizeGsm("abc")).isNull();
        assertThat(PayoutProfileRules.normalizeGsm("+0123")).isNull();
    }

    @Test
    void addressLength() {
        assertThat(PayoutProfileRules.validAddress("Kısa")).isFalse();
        assertThat(PayoutProfileRules.validAddress("Atatürk Cad. 1")).isTrue();
        assertThat(PayoutProfileRules.validAddress("x".repeat(256))).isFalse();
    }

    @Test
    void namesCompareTurkishCaseInsensitive() {
        assertThat(PayoutProfileRules.sameName("ŞAHİN TURİZM LTD. ŞTİ.", "Şahin  turizm Ltd. Şti.")).isTrue();
        assertThat(PayoutProfileRules.sameName("IŞIK OTEL", "ışık otel")).isTrue();
        assertThat(PayoutProfileRules.sameName("Işık Otel", "Isik Otel")).isFalse();
        assertThat(PayoutProfileRules.sameName("A", null)).isFalse();
    }
}
