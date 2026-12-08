package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** The cancellation mail subject names what was cancelled (airline cancel must not say "Sefer"). */
class OrderCancelSubjectTest {

    private static OrderEvent cancelled(String reason, String... verticals) {
        OrderEvent e = new OrderEvent();
        e.setCancelReason(reason);
        e.setItems(java.util.Arrays.stream(verticals)
                .map(v -> new OrderEvent.Item(v, "x", null, null, BigDecimal.TEN, null, BigDecimal.TEN)).toList());
        return e;
    }

    @Test
    void flightCancelledByAirline() {
        assertThat(OrderEventListener.cancelSubject(cancelled("Havayolu iptal etti", "FLIGHT"))).isEqualTo("Uçuşunuz iptal edildi");
    }

    @Test
    void busTripCancelledByCompany() {
        assertThat(OrderEventListener.cancelSubject(cancelled("Araç arızası", "BUS", "BUS"))).isEqualTo("Seferiniz iptal edildi");
    }

    @Test
    void otherOrdersAndCustomerCancels() {
        assertThat(OrderEventListener.cancelSubject(cancelled("Otel kapandı", "HOTEL"))).isEqualTo("Siparişiniz iptal edildi");
        assertThat(OrderEventListener.cancelSubject(cancelled("x", "FLIGHT", "HOTEL"))).isEqualTo("Siparişiniz iptal edildi");
        assertThat(OrderEventListener.cancelSubject(cancelled(null, "FLIGHT"))).isEqualTo("Siparişiniz iptal edildi");
        OrderEvent empty = new OrderEvent();
        empty.setItems(List.of());
        empty.setCancelReason("x");
        assertThat(OrderEventListener.cancelSubject(empty)).isEqualTo("Siparişiniz iptal edildi");
    }
}
