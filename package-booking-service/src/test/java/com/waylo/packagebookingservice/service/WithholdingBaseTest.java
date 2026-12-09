package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItemVertical;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.*;

/** E-ticaret stopajı base per item (IYZICO-CONTRACT.md 9.1). */
class WithholdingBaseTest {

    static BigDecimal d(String v) { return new BigDecimal(v); }

    @Test
    void hotelWithKdvTenAndKonaklamaTwoPercent() {
        // 1120.00 / 1.12 = 1000.00; KDV 100.00, konaklama 20.00 -> base 1000.00
        assertEquals(d("1000.00"), WithholdingBase.of(OrderItemVertical.HOTEL, d("1120.00"), null, null,
                "[{\"type\":\"KDV\",\"rate\":0.10,\"amount\":100.00},{\"type\":\"KONAKLAMA_VERGISI\",\"rate\":0.02,\"amount\":20.00}]"));
    }

    @Test
    void hotelWithKonaklamaOnePercentFromItsDatedTaxLine() {
        // 1110.00 / 1.11 = 1000.00
        assertEquals(d("1000.00"), WithholdingBase.of(OrderItemVertical.HOTEL, d("1110.00"), null, null,
                "[{\"type\":\"KDV\",\"rate\":0.10},{\"type\":\"KONAKLAMA_VERGISI\",\"rate\":0.01}]"));
    }

    @Test
    void carAndBusWithKdvTwenty() {
        assertEquals(d("500.00"), WithholdingBase.of(OrderItemVertical.CAR, d("600.00"), null, null,
                "[{\"type\":\"KDV\",\"rate\":0.20}]"));
        // 999.99 / 1.2 = 833.325 -> KDV 166.67 (half up), base absorbs the rounding: 833.32
        assertEquals(d("833.32"), WithholdingBase.of(OrderItemVertical.BUS, d("999.99"), null, null,
                "[{\"type\":\"KDV\",\"rate\":0.20}]"));
    }

    @Test
    void partnerDiscountLowersTheBasePlatformDiscountDoesNot() {
        String kdv = "[{\"type\":\"KDV\",\"rate\":0.20}]";
        assertEquals(d("400.00"), WithholdingBase.of(OrderItemVertical.CAR, d("600.00"), d("120.00"), "PARTNER", kdv));
        assertEquals(d("500.00"), WithholdingBase.of(OrderItemVertical.CAR, d("600.00"), d("120.00"), "PLATFORM", kdv));
    }

    @Test
    void flightIsNeverABase() {
        assertNull(WithholdingBase.of(OrderItemVertical.FLIGHT, d("2500.00"), null, null, null));
    }
}
