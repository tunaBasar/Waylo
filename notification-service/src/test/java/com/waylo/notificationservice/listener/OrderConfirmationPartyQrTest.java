package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** i3 (01.01.2027): one QR for a bus party; the mail says it is for all passengers and scanned once. */
class OrderConfirmationPartyQrTest {

    private OrderEvent paid(OrderEvent.Item item) {
        OrderEvent e = new OrderEvent();
        e.setEventType("ORDER_PAID");
        e.setOrderId(UUID.randomUUID());
        e.setCurrency("TRY");
        e.setTotalAmount(new BigDecimal("1600"));
        e.setItems(List.of(item));
        return e;
    }

    private OrderEvent.Item bus(String description, List<OrderEvent.Passenger> passengers) {
        return new OrderEvent.Item("BUS", description, "2027-01-20T09:00", null, new BigDecimal("1600"),
                UUID.randomUUID(), null, null, null, null, null, "AB12CD34", null, null, null, passengers, null);
    }

    @Test
    void twoPassengersGetTheOnceSentence() {
        String body = OrderEventListener.confirmationBody(paid(bus("Ankara - İstanbul, 20.01.2027 09:00",
                List.of(new OrderEvent.Passenger("Hüseyin Yılmaz", "1"), new OrderEvent.Passenger("Fatma Yılmaz", "2")))),
                "https://waylo.test", Map.of());
        assertThat(body).contains("QR kodunuz Seyahatlerim sayfasında. Bu kod 2 yolcunun tamamı içindir, binişte bir kez okutulur.");
    }

    @Test
    void seatsInTheLineCountWithoutAPassengerListAndOneSeatSaysNothing() {
        assertThat(OrderEventListener.busParty(List.of(bus("Ankara - İstanbul, 20.01.2027 09:00, koltuk 1, 2, 3", null)))).isEqualTo(3);
        String one = OrderEventListener.confirmationBody(paid(bus("Ankara - İstanbul, 20.01.2027 09:00, koltuk 1", null)),
                "https://waylo.test", Map.of());
        assertThat(one).doesNotContain("yolcunun tamamı");
    }
}
