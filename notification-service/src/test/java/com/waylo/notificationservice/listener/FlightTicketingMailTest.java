package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** fox 08.12: late DUFFEL ticketing mails and the pending line of the first confirmation. */
class FlightTicketingMailTest {

    private static OrderEvent event(String type) {
        OrderEvent e = new OrderEvent();
        e.setEventType(type);
        e.setOrderId(UUID.randomUUID());
        e.setCurrency("TRY");
        return e;
    }

    @Test
    void ticketedMailListsPnrTicketsSegmentsCarrierAgentAndTestMode() {
        OrderEvent e = event("FLIGHT_TICKETED");
        e.setPnr("ABC123");
        e.setTicketNumbers(List.of("1252100000001", "1252100000002"));
        e.setFlightSegments(List.of(new OrderEvent.Segment("BA675", "British Airways", "IST", "LHR",
                "2027-01-10T07:00:00Z", "2027-01-10T11:00:00Z")));
        e.setAirline("British Airways");
        e.setTestMode(true);
        String body = OrderEventListener.ticketedBody(e);
        assertThat(body).startsWith("Biletiniz kesildi.")
                .contains("PNR: ABC123", "1252100000001, 1252100000002", "BA675 IST - LHR, 10.01.2027 10:00 - 10.01.2027 14:00",
                        "Bu uçuşu British Airways gerçekleştirir. Bileti havayolu düzenler, Waylo satışa aracılık eder.", "Test modu: gerçek bilet kesilmez");
    }

    @Test
    void refusedSeatLineIsTheContractText() {
        OrderEvent e = event("FLIGHT_TICKETED");
        e.setPnr("SEAT13");
        e.setSeatRefundAmount(new BigDecimal("1177.39"));
        assertThat(OrderEventListener.ticketedBody(e)).contains("Seçtiğiniz ek hizmetler (koltuk veya bagaj) havayolu "
                + "tarafından onaylanmadı. Ücreti (₺1.177,39) kartınıza iade edildi.");
        e.setSeatRefundAmount(null);
        assertThat(OrderEventListener.ticketedBody(e)).doesNotContain("ek hizmetler");
        assertThat(OrderEventListener.seatRefusedText(new BigDecimal("450"))).contains("(₺450,00)");
    }

    @Test
    void liveTicketedMailHasNoTestLine() {
        OrderEvent e = event("FLIGHT_TICKETED");
        e.setPnr("ABC123");
        assertThat(OrderEventListener.ticketedBody(e)).doesNotContain("Test modu").contains("Bu uçuşu Havayolu gerçekleştirir. Bileti havayolu düzenler");
    }

    @Test
    void failedMailShowsReasonRefundWithFeeAndCardTiming() {
        OrderEvent e = event("FLIGHT_TICKETING_FAILED");
        e.setCancelReason("Havayolu biletinizi kesemedi.");
        e.setRefundAmount(new BigDecimal("5280.00"));
        String body = OrderEventListener.ticketFailedBody(e);
        assertThat(body).startsWith("Biletiniz kesilemedi.")
                .contains("Havayolu biletinizi kesemedi.", "İade tutarı (hizmet bedeli dahil): 5.280,00 TL",
                        "Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.");
    }

    @Test
    void confirmationOfPendingTicketSaysSeparateMailFollows() {
        OrderEvent e = event("ORDER_PAID");
        e.setTotalAmount(new BigDecimal("1000"));
        e.setItems(List.of(new OrderEvent.Item("FLIGHT", "IST - LHR", null, null, new BigDecimal("1000"),
                null, null, null, "BA", null, Boolean.TRUE)));
        assertThat(OrderEventListener.confirmationBody(e, null))
                .contains("Biletiniz kesiliyor, kesilince ayrıca e-posta göndereceğiz.");
        e.setItems(List.of(new OrderEvent.Item("FLIGHT", "IST - LHR", null, null, new BigDecimal("1000"),
                null, null, null, "BA", null)));
        assertThat(OrderEventListener.confirmationBody(e, null)).doesNotContain("Biletiniz kesiliyor");
    }
}
