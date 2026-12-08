package com.waylo.paymentservice.provider.iyzico;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/** IYZICO-CONTRACT.md 7: request vector verified live 08.12, response vector from the docs. */
class IyzicoSignatureTest {

    private static final String BODY = "{\"locale\":\"tr\",\"binNumber\":\"589004\",\"conversationId\":\"waylo-vector\"}";

    @Test
    void requestSignatureVector() {
        assertThat(IyzicoSignature.requestSignature("sandbox-test-secret-key", "123456789", "/payment/bin/check", BODY))
                .isEqualTo("cfa12fd348ee2ea50eb15881caaa936089da7f836bc53dc3d9df095b19a8591b");
    }

    @Test
    void authorizationHeaderVector() {
        assertThat(IyzicoSignature.authorization("sandbox-test-api-key", "sandbox-test-secret-key", "123456789",
                "/payment/bin/check", BODY)).isEqualTo("IYZWSv2 YXBpS2V5OnNhbmRib3gtdGVzdC1hcGkta2V5"
                + "JnJhbmRvbUtleToxMjM0NTY3ODkmc2lnbmF0dXJlOmNmYTEyZmQzNDhlZTJlYTUwZWIxNTg4MWNhYWE5MzYwODlkYTdmODM2YmM1M2RjM2Q5ZGYwOTVi"
                + "MTlhODU5MWI=");
    }

    @Test
    void responseSignatureVector() {
        String secret = "sandbox-qaIiLIxhjMgx3LSKIVvp6j17NunHOFtD";
        String expected = "836c3a6c8db86c81043f2ca74edb13518b54a813f454f8dd762f0dd658610173";
        assertThat(IyzicoSignature.responseSignature(secret, "22416032", "TRY", "basketId", "conversationId", "10.5", "10.5"))
                .isEqualTo(expected);
        assertThat(IyzicoSignature.verify(secret, expected, "22416032", "TRY", "basketId", "conversationId",
                IyzicoSignature.price(new BigDecimal("10.50")), IyzicoSignature.price("10.50"))).isTrue();
        assertThat(IyzicoSignature.verify(secret, expected.toUpperCase(), "22416032", "TRY", "basketId", "conversationId", "10.5", "10.5")).isTrue();
        assertThat(IyzicoSignature.verify(secret, expected, "22416032", "TRY", "basketId", "conversationId", "10.5", "10.6")).isFalse();
        assertThat(IyzicoSignature.verify(secret, null, "x")).isFalse();
    }

    @Test
    void trailingZerosAreRemoved() {
        assertThat(IyzicoSignature.price(new BigDecimal("50.00"))).isEqualTo("50");
        assertThat(IyzicoSignature.price(new BigDecimal("10.50"))).isEqualTo("10.5");
        assertThat(IyzicoSignature.price(new BigDecimal("100"))).isEqualTo("100");
        assertThat(IyzicoSignature.price(new BigDecimal("1E+2"))).isEqualTo("100");
        assertThat(IyzicoSignature.price("0.10")).isEqualTo("0.1");
    }
}
