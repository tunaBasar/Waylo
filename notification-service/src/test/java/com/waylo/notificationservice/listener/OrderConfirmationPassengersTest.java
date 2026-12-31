package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** PERSONA-FIXES 6.4: the confirmation mail lists passengers, the booking code, the cancellation line and the seller. */
class OrderConfirmationPassengersTest {

    private final UUID busCompany = UUID.randomUUID();

    private OrderEvent paid(OrderEvent.Item... items) {
        OrderEvent e = new OrderEvent();
        e.setEventType("ORDER_PAID");
        e.setOrderId(UUID.randomUUID());
        e.setCurrency("TRY");
        e.setTotalAmount(new BigDecimal("1000"));
        e.setItems(List.of(items));
        return e;
    }

    private OrderEvent.Item bus(List<OrderEvent.Passenger> passengers, String pnr, String cancel) {
        return new OrderEvent.Item("BUS", "İstanbul - Ankara, 05.01.2027 09:00", "2027-01-05T09:00", null, new BigDecimal("1000"),
                busCompany, null, null, null, null, null, pnr, null, null, null, passengers, cancel);
    }

    @Test
    void tourReturnIsTheDayOnly() {
        assertThat(OrderEventListener.returnDay("2027-01-30T23:59")).isEqualTo("2027-01-30");
        assertThat(OrderEventListener.returnDay("2027-01-30T23:59:00Z")).isEqualTo("2027-01-30T23:59:00Z");
        assertThat(OrderEventListener.when(OrderEventListener.returnDay("2027-01-30T23:59:00"))).isEqualTo("30.01.2027");
    }

    @Test
    void minorBusPassengerNamesTheGuardianWithoutPhone() {
        String body = OrderEventListener.confirmationBody(paid(bus(
                List.of(new OrderEvent.Passenger("Zeynep Kaya", "7", "Ayşe Kaya")), "AB12CD34", null)), "https://waylo.test", Map.of());
        assertThat(body).contains("  Yolcu: Zeynep Kaya (koltuk 7, veli Ayşe Kaya)");
    }

    @Test
    void busItemShowsPassengersSeatsPnrCancellationAndSeller() {
        String body = OrderEventListener.confirmationBody(paid(bus(
                List.of(new OrderEvent.Passenger("Ada Yılmaz", "12"), new OrderEvent.Passenger("Can Demir", "14")),
                "AB12CD34", "04.01.2027 21:00 saatine kadar ücretsiz iptal")), "https://waylo.test", Map.of(busCompany, "Mavi Turizm"));

        assertThat(body).contains("  Yolcu: Ada Yılmaz (koltuk 12), Can Demir (koltuk 14)")
                .contains("  Bilet kodu (PNR): AB12CD34")
                .contains("  İptal koşulu: 04.01.2027 21:00 saatine kadar ücretsiz iptal")
                .contains("  Taşıyıcı: Mavi Turizm").doesNotContain("Satıcı: Mavi Turizm");
    }

    @Test
    void hotelGuestIsMisafirAndOldEventsStayAsBefore() {
        OrderEvent.Item hotel = new OrderEvent.Item("HOTEL", "Deniz Otel", "2027-01-05", "2027-01-07", new BigDecimal("1000"),
                UUID.randomUUID(), null, null, null, null, null, null, null, null, null,
                List.of(new OrderEvent.Passenger("Ada Yılmaz", null)), "04.01.2027 gün sonuna kadar ücretsiz iptal");
        assertThat(OrderEventListener.confirmationBody(paid(hotel), "", Map.of()))
                .contains("  Misafir: Ada Yılmaz\n").doesNotContain("koltuk").doesNotContain("Satıcı:");

        OrderEvent.Item old = new OrderEvent.Item("BUS", "İstanbul - Ankara", null, null, new BigDecimal("1000"), busCompany, null);
        assertThat(OrderEventListener.confirmationBody(paid(old), ""))
                .doesNotContain("Yolcu:").doesNotContain("PNR").doesNotContain("İptal koşulu");
    }

    @Test
    void internalFlightPnrDoesNotTurnTheQrLineIntoAnETicketLine() {
        OrderEvent.Item flight = new OrderEvent.Item("FLIGHT", "TK 2140 IST-ESB", null, null, new BigDecimal("1000"),
                UUID.randomUUID(), null, null, "THY", null, null, "PNR123", null, null, null,
                List.of(new OrderEvent.Passenger("Ada Yılmaz", "7C")), "Hizmet başlangıcına kadar ücretsiz iptal");
        String body = OrderEventListener.confirmationBody(paid(flight), "", Map.of());
        assertThat(body).contains("Rezervasyon kodu (PNR): PNR123").contains("Yolcu: Ada Yılmaz (koltuk 7C)")
                .contains("QR kodunuz Seyahatlerim sayfasında.").doesNotContain("E-biletiniz");
    }

    @Test
    void liveDuffelWithPnrOnlyGetsTheETicketLineAndNoQr() {
        OrderEvent.Item duffel = new OrderEvent.Item("FLIGHT", "PC 1234 SAW-AYT", null, null, new BigDecimal("1000"),
                UUID.randomUUID(), null, null, "Pegasus", null, null, "XY7Z9Q", null, Boolean.FALSE, null,
                List.of(new OrderEvent.Passenger("Ada Yılmaz", null)), "Havayolunun ücret kurallarına göre iptal ve iade");
        String body = OrderEventListener.confirmationBody(paid(duffel), "", Map.of());
        assertThat(body).contains("Rezervasyon kodu (PNR): XY7Z9Q")
                .contains("E-biletiniz ve rezervasyon kodunuz Seyahatlerim sayfasında.")
                .doesNotContain("QR kodunuz").doesNotContain("Test modu");
    }
}
