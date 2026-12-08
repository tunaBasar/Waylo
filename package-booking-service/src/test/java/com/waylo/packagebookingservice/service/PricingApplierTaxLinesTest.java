package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItem;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/** TAX-ADMIN-CONTRACT.md 1.5 and 4: the order item keeps the tax lines of the quote; no rates means no lines. */
class PricingApplierTaxLinesTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    @Test
    void taxLinesOfTheQuoteAreKeptOnTheItem() throws Exception {
        var body = MAPPER.readTree("{\"netAmount\":11100.00,\"discountLines\":[],\"taxAmount\":1100.00,"
                + "\"taxLines\":[{\"type\":\"KDV\",\"rate\":0.10,\"amount\":1000.00},{\"type\":\"KONAKLAMA_VERGISI\",\"rate\":0.01,\"amount\":100.00}]}");
        PricingApplier.Priced p = PricingApplier.fromQuote(body, new BigDecimal("11100.00"), null);
        assertThat(p.tax()).isEqualByComparingTo("1100.00");
        OrderItem item = new OrderItem();
        p.applyTo(item);
        assertThat(item.getTaxLinesJson()).contains("KDV").contains("KONAKLAMA_VERGISI");
    }

    @Test
    void withoutRates_noLines() throws Exception {
        var body = MAPPER.readTree("{\"netAmount\":500.00,\"discountLines\":[],\"taxAmount\":null,\"taxLines\":[]}");
        PricingApplier.Priced p = PricingApplier.fromQuote(body, new BigDecimal("500.00"), null);
        assertThat(p.tax()).isNull();
        assertThat(p.taxLinesJson()).isNull();
    }
}
