package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.PricingClient;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * IYZICO-CONTRACT.md 9.1: an item sold at gross while pricing was down gets its dated tax lines from
 * POST /internal/pricing/tax-lines right before the stopaj base is computed; without an answer the base is the sale price.
 */
class EnsureTaxLinesTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private static OrderItem hotel(BigDecimal gross) {
        OrderItem i = new OrderItem();
        i.setId(UUID.randomUUID());
        i.setVertical(OrderItemVertical.HOTEL);
        i.setSupplierOrganizationId(UUID.randomUUID());
        i.setCheckIn(LocalDate.of(2026, 12, 20));
        i.setGrossAmount(gross);
        return i;
    }

    @Test
    void missingLinesAreFetchedAndTheBaseSplitsTheTaxesOut() throws Exception {
        PricingClient client = mock(PricingClient.class);
        when(client.taxLines(any())).thenReturn(MAPPER.readTree(
                "[{\"type\":\"KDV\",\"rate\":0.10,\"amount\":100.00},{\"type\":\"KONAKLAMA_VERGISI\",\"rate\":0.02,\"amount\":20.00}]"));
        OrderItem item = hotel(new BigDecimal("1120.00"));
        new PricingApplier(client).ensureTaxLines(item);
        verify(client).taxLines(new PricingClient.TaxLinesRequest("OTEL", item.getSupplierOrganizationId(),
                LocalDate.of(2026, 12, 20), new BigDecimal("1120.00")));
        assertThat(item.getTaxLinesJson()).contains("KDV").contains("KONAKLAMA_VERGISI");
        assertThat(WithholdingBase.of(OrderItemVertical.HOTEL, item.getGrossAmount(), null, null, item.getTaxLinesJson()))
                .isEqualByComparingTo("1000.00");
    }

    @Test
    void pricingDownFallsBackToTheSalePrice() {
        PricingClient client = mock(PricingClient.class);
        when(client.taxLines(any())).thenThrow(new RuntimeException("connection refused"));
        OrderItem item = hotel(new BigDecimal("1120.00"));
        PricingApplier applier = new PricingApplier(client);
        applier.ensureTaxLines(item);
        applier.ensureTaxLines(item); // second call: asks again, WARN only once per item (not asserted on the log)
        verify(client, times(2)).taxLines(any());
        assertThat(item.getTaxLinesJson()).isNull();
        assertThat(WithholdingBase.of(OrderItemVertical.HOTEL, item.getGrossAmount(), null, null, item.getTaxLinesJson()))
                .isEqualByComparingTo("1120.00");
    }

    @Test
    void itemsWithLinesAndFlightsDoNotCallPricing() {
        PricingClient client = mock(PricingClient.class);
        OrderItem withLines = hotel(new BigDecimal("1120.00"));
        withLines.setTaxLinesJson("[{\"type\":\"KDV\",\"rate\":0.10,\"amount\":100.00}]");
        OrderItem flight = hotel(new BigDecimal("900.00"));
        flight.setVertical(OrderItemVertical.FLIGHT);
        PricingApplier applier = new PricingApplier(client);
        applier.ensureTaxLines(withLines);
        applier.ensureTaxLines(flight);
        verifyNoInteractions(client);
    }

    @Test
    void busAsksWithTheIstanbulDepartureDay() throws Exception {
        PricingClient client = mock(PricingClient.class);
        when(client.taxLines(any())).thenReturn(MAPPER.readTree("[{\"type\":\"KDV\",\"rate\":0.20,\"amount\":200.00}]"));
        OrderItem bus = hotel(new BigDecimal("1200.00"));
        bus.setVertical(OrderItemVertical.BUS);
        bus.setCheckIn(null);
        bus.setDepartureAt(Instant.parse("2026-12-20T22:30:00Z")); // 21.12 01:30 Istanbul
        new PricingApplier(client).ensureTaxLines(bus);
        verify(client).taxLines(new PricingClient.TaxLinesRequest("OTOBÜS", bus.getSupplierOrganizationId(),
                LocalDate.of(2026, 12, 21), new BigDecimal("1200.00")));
        assertThat(WithholdingBase.of(OrderItemVertical.BUS, bus.getGrossAmount(), null, null, bus.getTaxLinesJson()))
                .isEqualByComparingTo("1000.00");
    }
}
