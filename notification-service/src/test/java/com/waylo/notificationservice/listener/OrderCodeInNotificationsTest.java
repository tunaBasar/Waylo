package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.text.MailText;
import com.waylo.notificationservice.text.OrderCode;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** i3 (01.01.2027): notifications name the short order code of the pages, and the cancel notification its refund. */
class OrderCodeInNotificationsTest {

    private final UUID orderId = UUID.fromString("f9bb70e2-502e-4c1a-9d3b-111122223333");

    private OrderEvent cancelled(BigDecimal refund) {
        OrderEvent e = new OrderEvent();
        e.setEventType("ORDER_CANCELLED");
        e.setOrderId(orderId);
        e.setCurrency("TRY");
        e.setTotalAmount(new BigDecimal("1600"));
        e.setRefundAmount(refund);
        e.setItems(List.of(new OrderEvent.Item("BUS", "Ankara - İstanbul, 20.01.2027 09:00", "2027-01-20T09:00", null,
                new BigDecimal("1600"), UUID.randomUUID(), refund, null, null, null, null, null, null, null, null, null, null)));
        return e;
    }

    @Test
    void theCodeIsShortEverywhere() {
        assertThat(OrderCode.of(orderId)).isEqualTo("#f9bb70e2");
        assertThat(OrderCode.of(null)).isEmpty();
        OrderEvent paid = cancelled(null);
        paid.setEventType("ORDER_PAID");
        String body = OrderEventListener.confirmationBody(paid, "https://waylo.test", Map.of());
        assertThat(body).startsWith("Siparişiniz onaylandı. Sipariş no: #f9bb70e2").contains("/orders/" + orderId);
        assertThat(OrderEventListener.refundBody(cancelled(new BigDecimal("1600")), MailText.TR))
                .contains("#f9bb70e2").doesNotContain("f9bb70e2-502e");
    }

    @Test
    void theCancelNotificationNamesTheRefund() {
        assertThat(OrderEventListener.refundPush(cancelled(new BigDecimal("1600")), MailText.TR))
                .startsWith("Siparişiniz iptal edildi. Sipariş no: #f9bb70e2").contains("₺1.600,00 iade edildi.");
        assertThat(OrderEventListener.refundPush(cancelled(new BigDecimal("1600")), MailText.EN)).contains("₺1,600.00 refunded.");
        assertThat(OrderEventListener.refundPush(cancelled(null), MailText.TR)).doesNotContain("iade edildi");
    }
}
