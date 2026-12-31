package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** FLIGHT-AGENT-CONTRACT.md section 2: the confirmation mail names the carrier and the selling agent of a flight. */
class OrderConfirmationFlightAgentTest {

    private static OrderEvent event(OrderEvent.Item item) {
        OrderEvent e = new OrderEvent();
        e.setOrderId(UUID.randomUUID());
        e.setCurrency("TRY");
        e.setTotalAmount(new BigDecimal("199.00"));
        e.setItems(List.of(item));
        return e;
    }

    @Test
    void flightShowsCarrierAgentAndFee() {
        String body = OrderEventListener.confirmationBody(event(new OrderEvent.Item("FLIGHT", "TK100 IST-ESB", "2027-01-10T06:30:00Z", null,
                new BigDecimal("150.00"), null, null, null, "Türk Hava Yolları", new BigDecimal("49.00"))), "");
        assertThat(body).contains("Bu uçuşu Türk Hava Yolları gerçekleştirir, Waylo satışa aracılık eder.").doesNotContain("Waylo Uçuş Satış")
                .contains("Hizmet bedeli: 49,00 TL (müşteri iptalinde iade edilmez)");
    }

    @Test
    void olderFlightWithoutAirlineStillNamesTheAgent() {
        String body = OrderEventListener.confirmationBody(event(new OrderEvent.Item("FLIGHT", "TK100", null, null,
                new BigDecimal("150.00"), null, null)), "");
        assertThat(body).contains("Bu uçuşu Havayolu gerçekleştirir, Waylo satışa aracılık eder.").doesNotContain("Hizmet bedeli");
    }

    @Test
    void hotelHasNoCarrierLines() {
        String body = OrderEventListener.confirmationBody(event(new OrderEvent.Item("HOTEL", "Otel", "2027-01-10", "2027-01-11",
                new BigDecimal("100.00"), null, null)), "");
        assertThat(body).doesNotContain("Bu uçuşu").doesNotContain("Satıcı acente");
    }

    @Test
    void duffelFlightShowsPnrTicketsTestModeAndNoQr() {
        String body = OrderEventListener.confirmationBody(event(new OrderEvent.Item("FLIGHT", "ZZ6075 IST-LHR, 29.12.2026 21:40", "2026-12-29T18:40:00Z", null,
                new BigDecimal("150.00"), null, null, null, "Duffel Airways", new BigDecimal("49.00"), null,
                "ABC123", List.of("235-1234567890", "2351234567891"), Boolean.TRUE)), "");
        assertThat(body).contains("Rezervasyon kodu (PNR): ABC123").contains("E-bilet no: 2351234567890, 2351234567891")
                .contains("Test modu: gerçek bilet kesilmez").contains("E-biletiniz ve rezervasyon kodunuz Seyahatlerim sayfasında.")
                .doesNotContain("QR kodunuz").doesNotContain("(29.12.2026").doesNotContain("null");
    }

    @Test
    void internalFlightHasSingleDateAndQr() {
        String body = OrderEventListener.confirmationBody(event(new OrderEvent.Item("FLIGHT", "CS9731 IST-ESB, 09.12.2026 04:52, koltuk 1B", "2026-12-09T01:52:00Z", null,
                new BigDecimal("150.00"), null, null, null, "Corendon", null)), "");
        assertThat(body).contains("CS9731 IST-ESB, 09.12.2026 04:52, koltuk 1B: ").contains("QR kodunuz Seyahatlerim sayfasında.")
                .doesNotContain("(09.12.2026").doesNotContain("PNR").doesNotContain("E-biletiniz");
    }
}
