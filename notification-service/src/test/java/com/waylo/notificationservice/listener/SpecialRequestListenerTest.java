package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.event.SpecialRequestEvent;
import com.waylo.notificationservice.text.MailText;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class SpecialRequestListenerTest {

    private static SpecialRequestEvent event(String decision, String note) {
        SpecialRequestEvent e = new SpecialRequestEvent();
        e.setUserId(UUID.randomUUID());
        e.setOrderId(UUID.randomUUID());
        e.setSubjectName("Deniz Otel, Standart oda");
        e.setDecision(decision);
        e.setReason(note);
        return e;
    }

    @Test
    void acceptedInTurkishAndEnglish() {
        String[] tr = SpecialRequestListener.text(event("ACCEPTED", "Bebek yatağı odada olacak."), "https://waylo.com.tr/", MailText.TR);
        assertThat(tr[0]).isEqualTo("Özel isteğiniz kabul edildi");
        assertThat(tr[1]).contains("Deniz Otel", "Firma özel isteğinizi kabul etti.", "Firmanın notu: Bebek yatağı odada olacak.",
                "https://waylo.com.tr/orders");
        String[] en = SpecialRequestListener.text(event("DECLINED", null), "https://waylo.com.tr", MailText.EN);
        assertThat(en[0]).isEqualTo("The company cannot meet your special request");
        assertThat(en[1]).doesNotContain("Note from the company");
    }

    @Test
    void unknownDecisionIsIgnored() {
        assertThat(SpecialRequestListener.text(event("MAYBE", null), "x", MailText.TR)).isNull();
    }

    @Test
    void mailLinesForRequestAndGuests() {
        OrderEvent.Item i = new OrderEvent.Item("HOTEL", "Deniz Otel", "2027-02-01", "2027-02-03", BigDecimal.TEN, null, null,
                null, null, null, null, null, null, null, null, null, null, null, "Bebek yatağı\nrica ediyoruz.", "Ayşe Yılmaz");
        assertThat(SpecialRequestMailLines.of(i, MailText.TR))
                .isEqualTo("  Misafirler: Ayşe Yılmaz\n  Özel istek: Bebek yatağı rica ediyoruz.\n");
        assertThat(SpecialRequestMailLines.of(i, MailText.EN)).contains("Guests: Ayşe Yılmaz", "Special request: ");
    }

    @Test
    void hotelMailForAGuestNameChange() {
        SpecialRequestEvent e = new SpecialRequestEvent();
        e.setOrderId(UUID.randomUUID());
        e.setSubjectName("Deniz Otel, Standart oda");
        e.setStartsAt("2027-02-01");
        e.setOldNames("Ayşe Yılmaz");
        e.setNewNames("1. oda: Ayşe Yılmaz; 2. oda: Ali Veli");
        String[] t = SpecialRequestListener.hotelText(e, "https://waylo.com.tr/");
        assertThat(t[0]).isEqualTo("Misafir adı değişti");
        assertThat(t[1]).contains("Eski: Ayşe Yılmaz", "Yeni: 1. oda: Ayşe Yılmaz; 2. oda: Ali Veli", "https://waylo.com.tr/partner/orders");
    }
}
