package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.PartnerEvent;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** DECISIONS-3112 2.2 and 2.3: deadline in the licence rejection mail, company mail of a licence cancel. */
class PartnerDecisionLicenceDeadlineTest {

    private static PartnerEvent licence(String decision, Instant deadline) {
        PartnerEvent e = new PartnerEvent();
        e.setEventType("LICENCE_DECIDED");
        e.setUserId(UUID.randomUUID());
        e.setDecision(decision);
        e.setReason("Fotoğraf okunmuyor");
        e.setDeadline(deadline);
        return e;
    }

    @Test
    void rejection_withWaitingRental_namesTheDeadlineInIstanbulTime() {
        String body = PartnerDecisionListener.licenceText(licence("REJECTED", Instant.parse("2027-02-09T07:00:00Z")), "https://w")[1];
        assertThat(body).contains("Açıklama: Fotoğraf okunmuyor")
                .contains("09.02.2027 10:00 tarihine kadar yeniden yükleyin, yoksa araç ücretsiz iptal edilir.");
    }

    @Test
    void rejection_withoutWaitingRental_andApproval_haveNoDeadlineLine() {
        assertThat(PartnerDecisionListener.licenceText(licence("REJECTED", null), "")[1]).doesNotContain("tarihine kadar");
        assertThat(PartnerDecisionListener.licenceText(licence("APPROVED", Instant.now()), "")[1]).doesNotContain("tarihine kadar");
    }

    @Test
    void rentalCancelledByWaylo_mailsTheCompany() {
        PartnerEvent e = new PartnerEvent();
        e.setEventType("PARTNER_DECISION");
        e.setOrganizationId(UUID.randomUUID());
        e.setSubjectType("RENTAL");
        e.setSubjectName("teslim 10.02.2027 10:00");
        e.setDecision("CANCELLED");
        e.setReason("Müşterinin ehliyeti teslimden 24 saat öncesine kadar onaylanmadı.");
        e.setLink("/partner/car/rentals");
        String[] t = PartnerDecisionListener.decisionText(e, "https://w");
        assertThat(t[0]).isEqualTo("Kiralama Waylo tarafından iptal edildi");
        assertThat(t[1]).contains("(teslim 10.02.2027 10:00)").contains("Açıklama: Müşterinin ehliyeti")
                .contains("https://w/partner/car/rentals");
        e.setDecision("APPROVED");
        assertThat(PartnerDecisionListener.decisionText(e, "")).isNull();
    }
}
