package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.text.MailText;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** Contract 9.3: tour confirmation lists departure, return and meeting place in the reader's language. */
class TourConfirmationMailTest {

    private static OrderEvent event() {
        OrderEvent e = new OrderEvent();
        e.setOrderId(UUID.fromString("11111111-2222-3333-4444-555555555555"));
        e.setCurrency("TRY");
        e.setItems(List.of(new OrderEvent.Item("TOUR", "Kapadokya Balon Turu, 10.01.2027 05:30, 2 yetişkin, 1 çocuk",
                "2027-01-10T05:30", "2027-01-11T18:00", new BigDecimal("9000.00"), null, null, null, null, null, null,
                null, null, null, null, List.of(new OrderEvent.Passenger("Ayşe Yılmaz", null)), null, "Göreme Otogarı önü")));
        return e;
    }

    @Test
    void english() {
        String body = OrderEventListener.confirmationBody(event(), "", Map.of(), MailText.EN);
        assertThat(body).contains("Kapadokya Balon Turu, 10/01/2027 05:30, 2 adults, 1 child")
                .contains("Travellers: Ayşe Yılmaz").contains("Departure: 10/01/2027 05:30").contains("Return: 11/01/2027").doesNotContain("18:00")
                .contains("Meeting point: Göreme Otogarı önü").doesNotContain("Hareket").doesNotContain("yetişkin");
    }

    @Test
    void turkishUnchangedPlusNewLines() {
        String body = OrderEventListener.confirmationBody(event(), "", Map.of(), MailText.TR);
        assertThat(body).contains("Kapadokya Balon Turu, 10.01.2027 05:30, 2 yetişkin, 1 çocuk")
                .contains("Katılımcı: Ayşe Yılmaz").contains("Hareket: 10.01.2027 05:30").contains("Dönüş: 11.01.2027").doesNotContain("18:00")
                .contains("Buluşma noktası: Göreme Otogarı önü");
    }
}
