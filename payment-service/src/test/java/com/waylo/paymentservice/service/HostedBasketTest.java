package com.waylo.paymentservice.service;

import com.waylo.paymentservice.exception.BadRequestException;
import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.provider.PaymentProvider;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** IYZICO-CONTRACT.md 3.2, 4.1 basket mapping and 1, 3.1 return URL allow-list. */
class HostedBasketTest {

    private static final BigDecimal RESERVE = new BigDecimal("0.05");

    @Test
    void serviceFeeGoesInsideTheFlightItemAndLinesAddUpToTheAmount() {
        UUID hotel = UUID.randomUUID();
        UUID flight = UUID.randomUUID();
        HostedBasket.Basket b = HostedBasket.build(List.of(
                new HostedBasket.Line(hotel, "HOTEL", new BigDecimal("1000.00"), BigDecimal.ZERO, "smk-h", new BigDecimal("850.00")),
                new HostedBasket.Line(flight, "FLIGHT", new BigDecimal("2000.00"), new BigDecimal("49.90"), "smk-w", new BigDecimal("2000.00"))),
                new BigDecimal("3049.90"), RESERVE);
        assertThat(b.items()).hasSize(2);
        PaymentProvider.BasketItem f = b.items().get(1);
        assertThat(f.price()).isEqualByComparingTo("2049.90");
        assertThat(f.category()).isEqualTo("Uçak bileti");
        // cap: min(2000.00, 2049.90 x 0.95 = 1947.40)
        assertThat(f.subMerchantPrice()).isEqualByComparingTo("1947.40");
        // supplier share below the cap stays as is
        assertThat(b.items().get(0).subMerchantPrice()).isEqualByComparingTo("850.00");
        assertThat(b.items().get(0).category()).isEqualTo("Konaklama");
        assertThat(b.zeroRefs()).isEmpty();
    }

    @Test
    void zeroItemStaysOutWithAZeroItemRef() {
        UUID bus = UUID.randomUUID();
        UUID hotel = UUID.randomUUID();
        HostedBasket.Basket b = HostedBasket.build(List.of(
                new HostedBasket.Line(bus, "BUS", BigDecimal.ZERO.setScale(2), BigDecimal.ZERO, "smk-b", BigDecimal.ZERO),
                new HostedBasket.Line(hotel, "HOTEL", new BigDecimal("100.00"), BigDecimal.ZERO, "smk-h", new BigDecimal("90.00"))),
                new BigDecimal("100.00"), RESERVE);
        assertThat(b.items()).extracting(PaymentProvider.BasketItem::orderItemId).containsExactly(hotel);
        assertThat(b.zeroRefs()).containsEntry(bus, "ZERO-ITEM-" + bus);
    }

    @Test
    void sumMustEqualTheAmount() {
        assertThatThrownBy(() -> HostedBasket.build(List.of(
                new HostedBasket.Line(UUID.randomUUID(), "CAR", new BigDecimal("10.00"), BigDecimal.ZERO, "k", BigDecimal.ONE)),
                new BigDecimal("11.00"), RESERVE)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void providerLimitIsRefusedBeforeCallingTheProvider() {
        assertThatThrownBy(() -> HostedBasket.requireBelowLimit(new BigDecimal("100000.00")))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> {
                    assertThat(e.getRuleCode()).isEqualTo("AMOUNT_ABOVE_PROVIDER_LIMIT");
                    assertThat(e.getMessage()).isEqualTo("Bu tutarda tek ödeme şu an alınamıyor, sepeti bölerek deneyin.");
                });
        HostedBasket.requireBelowLimit(new BigDecimal("99999.99"));
    }

    @Test
    void returnUrlAllowList() {
        String web = "http://localhost:3000/odeme/sonuc";
        assertThat(ReturnUrls.resolve("WEB", "https://evil.example", web, true)).isEqualTo(web);
        assertThat(ReturnUrls.resolve("MOBILE", "waylo://odeme/sonuc", web, false)).isEqualTo("waylo://odeme/sonuc");
        assertThat(ReturnUrls.resolve("MOBILE", "exp://192.168.1.5:8081/--/odeme/sonuc", web, true)).startsWith("exp://");
        assertThatThrownBy(() -> ReturnUrls.resolve("MOBILE", "exp://x/--/odeme/sonuc", web, false))
                .isInstanceOfSatisfying(BadRequestException.class, e -> assertThat(e.getCode()).isEqualTo("RETURN_URL_NOT_ALLOWED"));
        assertThatThrownBy(() -> ReturnUrls.resolve("MOBILE", "https://evil.example", web, true)).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> ReturnUrls.resolve("MOBILE", null, web, true)).isInstanceOf(BadRequestException.class);
        UUID i = UUID.randomUUID();
        UUID o = UUID.randomUUID();
        assertThat(ReturnUrls.withResult(web, i, o, "success")).isEqualTo(web + "?intent=" + i + "&order=" + o + "&result=success");
    }

    @Test
    void callbackUrlFromForwardedHeadersOrConfig() {
        assertThat(ReturnUrls.callbackUrl("", "http", "10.0.2.2:8080", "http://payment:8087"))
                .isEqualTo("http://10.0.2.2:8080/api/payments/hosted/callback");
        assertThat(ReturnUrls.callbackUrl("https://api.waylo.com.tr/", null, "localhost:8080", "x"))
                .isEqualTo("https://api.waylo.com.tr/api/payments/hosted/callback");
        assertThatThrownBy(() -> ReturnUrls.callbackUrl("", "http", "evil.com/x?", "x")).isInstanceOf(BadRequestException.class);
    }
}
