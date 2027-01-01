package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.PartnerEvent;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** DECISIONS-3112 1.5 and 1.6: car return mail texts. */
class CarReturnMailTextTest {

    @Test
    void customerMailNamesTheExtraAmountsInTheCustomersLanguage() {
        PartnerEvent e = new PartnerEvent();
        e.setDecision("RECORDED");
        e.setSubjectName("NO_DAMAGE");
        e.setAmounts("LATE=1600.00;FUEL=300.50;BOGUS=1");
        e.setCurrency("TRY");
        String tr = CarReturnMailText.customer(e, "")[1];
        assertThat(tr).contains("Firmanın kaydettiği ek tutarlar: Geç iade 1.600,00 TL, Yakıt farkı 300,50 TL");
        String en = CarReturnMailText.customer(e, "", com.waylo.notificationservice.text.MailText.of("en"))[1];
        assertThat(en).contains("Extra amounts the company recorded: Late return ₺1,600.00, Fuel difference ₺300.50");
        e.setAmounts("");
        assertThat(CarReturnMailText.customer(e, "")[1]).doesNotContain("ek tutarlar");
    }

    @Test
    void customerMailNamesDamageTheNoticeAndTheOrderLink() {
        PartnerEvent e = new PartnerEvent();
        e.setUserId(UUID.randomUUID());
        e.setDecision("RECORDED");
        e.setSubjectName("DAMAGE");
        e.setLink("/orders/abc");
        String[] t = CarReturnMailText.customer(e, "https://waylo.example/");
        assertThat(t[0]).isEqualTo("Aracınızın iadesi kaydedildi");
        assertThat(t[1]).contains("hasar kaydetti").contains("Bu tutarları Waylo tahsil etmez, depozitonuzdan firma düşer.")
                .endsWith("https://waylo.example/orders/abc");
    }

    @Test
    void correctionHasItsOwnSubject() {
        PartnerEvent e = new PartnerEvent();
        e.setDecision("CORRECTED");
        e.setSubjectName("NO_DAMAGE");
        String[] t = CarReturnMailText.customer(e, "");
        assertThat(t[0]).isEqualTo("Araç iade kaydınız güncellendi");
        assertThat(t[1]).doesNotContain("hasar");
    }

    @Test
    void companyReminderGoesThroughTheDecisionTexts() {
        PartnerEvent e = new PartnerEvent();
        e.setSubjectType("RENTAL_RETURN");
        e.setDecision("REMINDER");
        e.setLink("/partner/car/rentals/r1/return");
        String[] t = PartnerDecisionListener.decisionText(e, "https://waylo.example");
        assertThat(t[0]).isEqualTo("Dönüş onayı bekliyor");
        assertThat(t[1]).endsWith("https://waylo.example/partner/car/rentals/r1/return");
    }
}
