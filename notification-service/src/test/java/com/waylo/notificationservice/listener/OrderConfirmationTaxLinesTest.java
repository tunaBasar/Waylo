package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** TAX-ADMIN-CONTRACT.md section 4: the confirmation mail lists the taxes inside the price, only when lines exist. */
class OrderConfirmationTaxLinesTest {

    private static OrderEvent event(List<OrderEvent.TaxLine> lines) {
        OrderEvent e = new OrderEvent();
        e.setOrderId(UUID.randomUUID());
        e.setCurrency("TRY");
        e.setTotalAmount(new BigDecimal("11100.00"));
        e.setItems(List.of(new OrderEvent.Item("HOTEL", "Otel Test", "2027-01-10", "2027-01-11", new BigDecimal("11100.00"), null, null, lines)));
        return e;
    }

    @Test
    void taxLinesAreListedUnderTheItem() {
        String body = OrderEventListener.confirmationBody(event(List.of(
                new OrderEvent.TaxLine("KDV", new BigDecimal("1000.00")),
                new OrderEvent.TaxLine("KONAKLAMA_VERGISI", new BigDecimal("100.00")))), "https://waylo.test");
        assertThat(body).contains("Vergiler dahil: KDV 1.000,00 TL, Konaklama vergisi 100,00 TL");
    }

    @Test
    void withoutLines_noTaxLine() {
        assertThat(OrderEventListener.confirmationBody(event(null), "")).doesNotContain("Vergiler dahil");
        assertThat(OrderEventListener.confirmationBody(event(List.of()), "")).doesNotContain("Vergiler dahil");
    }
}
