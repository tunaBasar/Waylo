package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** D105: the customer mail of a single item cancel names the item while the order stays active. */
class ItemCancelTextTest {

    private static OrderEvent cancelled(boolean itemCancel, String vertical, String refund) {
        OrderEvent e = new OrderEvent();
        e.setOrderId(UUID.randomUUID());
        e.setCurrency("TRY");
        e.setPaid(true);
        e.setItemCancel(itemCancel);
        e.setRefundAmount(new BigDecimal(refund));
        e.setItems(List.of(new OrderEvent.Item(vertical, "Otel Test", "2026-12-01", "2026-12-03", new BigDecimal("1500"), null, null)));
        return e;
    }

    @Test
    void hotelItemCancel_namesTheHotel_withTheRefundLine() {
        OrderEvent e = cancelled(true, "HOTEL", "1500.00");
        assertThat(OrderEventListener.cancelSubject(e)).isEqualTo("Otel rezervasyonunuz iptal edildi");
        String body = OrderEventListener.refundBody(e);
        assertThat(body).startsWith("Otel rezervasyonunuz iptal edildi.").contains("Otel Test").contains("₺1.500,00 iade edildi. Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.")
                .doesNotContain("Siparişiniz iptal edildi");
    }

    @Test
    void carAndBusItemCancel_areNamedByTheirVertical() {
        assertThat(OrderEventListener.cancelSubject(cancelled(true, "CAR", "100"))).isEqualTo("Araç rezervasyonunuz iptal edildi");
        assertThat(OrderEventListener.cancelSubject(cancelled(true, "BUS", "100"))).isEqualTo("Biletiniz iptal edildi");
    }

    @Test
    void nonRefundableItemCancel_saysNoRefund() {
        String body = OrderEventListener.refundBody(cancelled(true, "HOTEL", "0.00"));
        assertThat(body).startsWith("Otel rezervasyonunuz iptal edildi.").contains("iade yapılmayacaktır");
    }

    @Test
    void wholeOrderCancel_keepsTheOrderText() {
        OrderEvent e = cancelled(false, "HOTEL", "1500.00");
        assertThat(OrderEventListener.cancelSubject(e)).isEqualTo("Siparişiniz iptal edildi");
        assertThat(OrderEventListener.refundBody(e)).startsWith("Siparişiniz iptal edildi.");
    }

    @Test
    void flightItemCancel_namesTheTicket_andKeepsTheAirlineCreditsLine() {
        OrderEvent e = cancelled(true, "FLIGHT", "0.00");
        e.setCancelReason("İade, havayolu kredisi olarak verilir; kod e-postayla gönderilir.");
        assertThat(OrderEventListener.cancelSubject(e)).isEqualTo("Uçuş biletiniz iptal edildi");
        assertThat(OrderEventListener.refundBody(e)).startsWith("Uçuş biletiniz iptal edildi.").contains("havayolu kredisi");
        assertThat(OrderEventListener.cancelSubject(cancelled(true, "FLIGHT", "3951.02"))).isEqualTo("Uçuş biletiniz iptal edildi");
        assertThat(OrderEventListener.refundBody(cancelled(true, "FLIGHT", "3951.02"))).contains("₺3.951,02 iade edildi.");
    }

    @Test
    void carrierCancel_neverUsesTheItemText() {
        OrderEvent e = cancelled(false, "BUS", "100");
        e.setCancelReason("Sefer firma tarafından iptal edildi.");
        assertThat(OrderEventListener.cancelSubject(e)).isEqualTo("Seferiniz iptal edildi");
    }
}
