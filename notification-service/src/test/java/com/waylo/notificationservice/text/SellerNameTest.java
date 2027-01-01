package com.waylo.notificationservice.text;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class SellerNameTest {

    @Test
    void hotelAndOperatorInOneForm() {
        String hotel = SellerName.hotelOf("Kaleiçi Yat Limanı Pansiyon · Deniz manzaralı oda · 2 gece");
        assertThat(hotel).isEqualTo("Kaleiçi Yat Limanı Pansiyon");
        assertThat(SellerName.of(hotel, "Kuşkonmaz Konukevleri", MailText.TR))
                .isEqualTo("Kaleiçi Yat Limanı Pansiyon (işletmeci: Kuşkonmaz Konukevleri)");
        assertThat(SellerName.of(hotel, "Kuşkonmaz Konukevleri", MailText.EN))
                .isEqualTo("Kaleiçi Yat Limanı Pansiyon (operated by Kuşkonmaz Konukevleri)");
    }

    @Test
    void oneNameWhenTheOtherIsMissingOrTheSame() {
        assertThat(SellerName.of(null, "Kuşkonmaz Konukevleri", MailText.TR)).isEqualTo("Kuşkonmaz Konukevleri");
        assertThat(SellerName.of("Otel A", " ", MailText.TR)).isEqualTo("Otel A");
        assertThat(SellerName.of("Otel A", "otel a", MailText.TR)).isEqualTo("Otel A");
        assertThat(SellerName.hotelOf(null)).isNull();
    }
}
