package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.SpecialRequestEvent;
import com.waylo.notificationservice.text.MailText;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

/** z7 (order #a96f023c): the hotel declined the 12 kg dog; the mail says what he can do now. */
class DeclinedRequestNextStepsTest {

    private SpecialRequestEvent declined() {
        SpecialRequestEvent e = new SpecialRequestEvent();
        e.setDecision("DECLINED");
        e.setSubjectName("Mavi Konak Kaş · Standart · 22.01.2027-25.01.2027, 3 gece, 1 oda");
        e.setReason("Yalnız 5 kg'a kadar evcil hayvan kabul ediyoruz.");
        e.setVertical("HOTEL");
        e.setFreeCancelUntil(Instant.parse("2027-01-18T20:59:00Z"));
        e.setPaidAmount(new BigDecimal("7600.00"));
        e.setCurrency("TRY");
        return e;
    }

    @Test
    void declinedMail_namesTheFreeCancelTimeTheAmountAndAnotherHotel() {
        String body = SpecialRequestListener.text(declined(), "https://w.test", MailText.TR)[1];
        assertThat(body).contains("Firmanın notu: Yalnız 5 kg'a kadar")
                .contains("Şimdi ne yapabilirsiniz?\n- 18.01.2027 23:59 tarihine kadar ücretsiz iptal edebilirsiniz. İade: ₺7.600,00, kartınıza.")
                .contains("- Aynı şehirde, aynı tarihlerde başka otel bulabilirsiniz.")
                .endsWith("Ayrıntıları görün: https://w.test/orders");
    }

    @Test
    void midnightDeadline_isTheEndOfTheDayBefore() {
        SpecialRequestEvent e = declined();
        e.setFreeCancelUntil(Instant.parse("2027-01-26T21:00:00Z")); // 27.01.2027 00:00 Istanbul
        assertThat(SpecialRequestListener.declinedNextSteps(e, Instant.parse("2027-01-20T00:00:00Z"), MailText.TR))
                .contains("26.01.2027 gün sonuna kadar ücretsiz iptal edebilirsiniz.").doesNotContain("27.01.2027");
    }

    @Test
    void pastDeadline_noFreeLine_acceptedOrWithoutFacts_noBlock() {
        assertThat(SpecialRequestListener.declinedNextSteps(declined(), Instant.parse("2027-01-19T00:00:00Z"), MailText.TR))
                .doesNotContain("ücretsiz iptal").contains("başka otel");
        SpecialRequestEvent old = declined();
        old.setVertical(null);
        assertThat(SpecialRequestListener.text(old, "https://w.test", MailText.TR)[1]).doesNotContain("Şimdi ne yapabilirsiniz?");
        SpecialRequestEvent ok = declined();
        ok.setDecision("ACCEPTED");
        assertThat(SpecialRequestListener.text(ok, "https://w.test", MailText.TR)[1]).doesNotContain("Şimdi ne yapabilirsiniz?");
    }
}
