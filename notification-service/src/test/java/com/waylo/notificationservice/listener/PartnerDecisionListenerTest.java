package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.AuthOrganizationClient;
import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.event.PartnerEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.kafka.support.Acknowledgment;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** PERSONA-FIXES 6.1-6.3: partner-events decision mails (owners) and licence decisions (customer). */
class PartnerDecisionListenerTest {

    private final ProcessedEventRepository processed = mock(ProcessedEventRepository.class);
    private final AuthOrganizationClient auth = mock(AuthOrganizationClient.class);
    private final CrmServiceClient crm = mock(CrmServiceClient.class);
    private final NotificationService notifications = mock(NotificationService.class);
    private final Acknowledgment ack = mock(Acknowledgment.class);
    private final PartnerDecisionListener listener =
            new PartnerDecisionListener(processed, auth, crm, notifications, "https://waylo.test/", Duration.ofHours(24), null);
    private final UUID orgId = UUID.randomUUID();

    private PartnerEvent decision(String subjectType, String subjectName, String decision, String reason) {
        PartnerEvent e = new PartnerEvent();
        e.setEventType("PARTNER_DECISION");
        e.setOrganizationId(orgId);
        e.setSubjectType(subjectType);
        e.setSubjectName(subjectName);
        e.setDecision(decision);
        e.setReason(reason);
        return e;
    }

    private static ConsumerRecord<String, Object> rec(Object v, long ts) {
        return new ConsumerRecord<>("partner-events", 0, 0L, ts, org.apache.kafka.common.record.TimestampType.CREATE_TIME,
                0, 0, "k", v, new org.apache.kafka.common.header.internals.RecordHeaders(), java.util.Optional.empty());
    }

    private void handle(Object v) { listener.handle(rec(v, System.currentTimeMillis()), ack); }

    private List<NotificationRequest> sent() {
        ArgumentCaptor<NotificationRequest> c = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications, atLeast(0)).send(c.capture());
        return c.getAllValues();
    }

    @Test
    void documentRejectionGoesToEveryOwnerOnceWithReasonAndOneLink() {
        when(auth.contacts(orgId)).thenReturn(new AuthOrganizationClient.OrganizationContacts(List.of("o1@x.test", "o2@x.test")));
        handle(decision("DOCUMENT", "Vergi levhası", "REJECTED", "Belge okunmuyor"));

        List<NotificationRequest> mails = sent();
        assertThat(mails).hasSize(2).allSatisfy(m -> {
            assertThat(m.type()).isEqualTo(NotificationType.EMAIL);
            assertThat(m.subject()).isEqualTo("Belgeniz reddedildi: Vergi levhası");
            assertThat(m.body()).contains("Açıklama: Belge okunmuyor").contains("https://waylo.test/partner/documents");
        });
        assertThat(mails).extracting(NotificationRequest::recipient).containsExactly("o1@x.test", "o2@x.test");
        verify(processed).save(any());
        verify(ack).acknowledge();
    }

    @Test
    void alreadyProcessedEventSendsNothing() {
        when(processed.existsByEventIdAndConsumerGroup(any(), eq(PartnerDecisionListener.GROUP))).thenReturn(true);
        handle(decision("ORGANIZATION", "Demo Otel", "APPROVED", null));
        verifyNoInteractions(notifications, auth);
        verify(ack).acknowledge();
    }

    @Test
    void eventOlderThan24hIsSkippedButMarkedProcessed() {
        listener.handle(rec(decision("ORGANIZATION", "Demo", "APPROVED", null), System.currentTimeMillis() - 48L * 3600_000), ack);
        verifyNoInteractions(notifications, auth);
        verify(processed).save(any());
        verify(ack).acknowledge();
    }

    @Test
    void unknownEventTypeOrOtherClassIsAcknowledgedAndIgnored() {
        PartnerEvent other = decision("DOCUMENT", "X", "APPROVED", null);
        other.setEventType("SOMETHING_NEW");
        handle(other);
        handle(new OrderEvent());
        handle(decision("UNKNOWN_SUBJECT", "X", "APPROVED", null));
        verifyNoInteractions(notifications);
        verify(ack, times(3)).acknowledge();
    }

    @Test
    void ownerLookupFailureFailsSoft() {
        when(auth.contacts(orgId)).thenThrow(new RuntimeException("auth down"));
        handle(decision("DOCUMENT", "Vergi levhası", "APPROVED", null));
        verifyNoInteractions(notifications);
        verify(processed).save(any());
        verify(ack).acknowledge();
    }

    @Test
    void subjectsPerDecision() {
        assertThat(PartnerDecisionListener.decisionText(decision("ORGANIZATION", "A", "APPROVED", null), "")[0]).isEqualTo("Başvurunuz onaylandı");
        assertThat(PartnerDecisionListener.decisionText(decision("ORGANIZATION", "A", "RETURNED", "Eksik"), "")[0]).isEqualTo("Başvurunuz geri çevrildi");
        assertThat(PartnerDecisionListener.decisionText(decision("ORGANIZATION", "A", "SUSPENDED", "x"), "")[0]).isEqualTo("İşletmeniz askıya alındı");
        assertThat(PartnerDecisionListener.decisionText(decision("DOCUMENT", "Ruhsat", "APPROVED", null), "")[0]).isEqualTo("Belgeniz onaylandı: Ruhsat");
        assertThat(PartnerDecisionListener.decisionText(decision("PUBLICATION", "Deniz Otel", "APPROVED", null), "")[0]).isEqualTo("Oteliniz yayında: Deniz Otel");
        assertThat(PartnerDecisionListener.decisionText(decision("PUBLICATION", "Deniz Otel", "REJECTED", "Foto"), "")[0]).isEqualTo("Yayın isteğiniz geri çevrildi: Deniz Otel");
        PartnerEvent agency = decision("ORGANIZATION", "Acente", "APPROVED", null);
        agency.setBusinessType("TRAVEL_AGENCY");
        assertThat(String.join(" ", PartnerDecisionListener.decisionText(agency, ""))).contains("Şimdi ilk turunuzu ekleyebilirsiniz")
                .doesNotContain("satışa başlayabilirsiniz");
        assertThat(PartnerDecisionListener.nextStep("BUS")).contains("seferlerinizi");
        assertThat(PartnerDecisionListener.nextStep(null)).contains("ilanlarınızı");
        assertThat(PartnerDecisionListener.decisionText(decision("TOUR", "Kapadokya turu", "APPROVED", null), "")[0]).isEqualTo("Turunuz yayında: Kapadokya turu");
        assertThat(PartnerDecisionListener.decisionText(decision("TOUR", "Kapadokya turu", "RETURNED", "Program eksik"), "")[0]).isEqualTo("Turunuz geri gönderildi: Kapadokya turu");
        assertThat(PartnerDecisionListener.decisionText(decision("TOUR_PHOTO", "Kapadokya turu", "REJECTED", "Bulanık"), "")[0]).isEqualTo("Tur fotoğrafınız reddedildi: Kapadokya turu");
        // DECISIONS-3112 8.4a: decision day of the minimum
        String[] before = PartnerDecisionListener.decisionText(decision("TOUR_DEPARTURE", "Kapadokya turu, 30.06.2027", "MIN_REMINDER", "Onaylı katılımcı 4, en az 10. Karar günü 10.06.2027."), "");
        assertThat(before[0]).isEqualTo("Asgari katılım için karar günü yaklaşıyor: Kapadokya turu, 30.06.2027");
        assertThat(before[1]).contains("3 gün sonra").contains("yine de yapabilir").contains("tamamı iade").contains("Açıklama: Onaylı katılımcı 4");
        String[] day = PartnerDecisionListener.decisionText(decision("TOUR_DEPARTURE", "Kapadokya turu, 30.06.2027", "MIN_DAY", null), "");
        assertThat(day[0]).isEqualTo("Asgari katılım için karar günü: Kapadokya turu, 30.06.2027");
        assertThat(day[1]).contains("yeni satış yapılmaz");
        assertThat(PartnerDecisionListener.decisionText(decision("TOUR_DEPARTURE", "x", "APPROVED", null), "")).isNull();
        PartnerEvent tursab = decision("DOCUMENT", "TÜRSAB belgesi", "REJECTED", "Lisans iptal edildi");
        tursab.setSource("package-booking-service");
        tursab.setRevoked(Boolean.TRUE);
        String[] tursabText = PartnerDecisionListener.decisionText(tursab, "");
        assertThat(tursabText[0]).isEqualTo("Belgenizin onayı geri alındı: TÜRSAB belgesi");
        assertThat(String.join(" ", tursabText)).contains("/partner/tour/documents");
        assertThat(PartnerDecisionListener.decisionText(decision("PAYOUT_PROFILE", null, "REJECTED", "Unvan"), "")[0]).isEqualTo("Ödeme bilgileriniz onaylanmadı");
        assertThat(PartnerDecisionListener.decisionText(decision("BANK_ACCOUNT", null, "APPROVED", null), "")[0]).isEqualTo("Banka hesabınız onaylandı");
        PartnerEvent revoked = decision("DOCUMENT", "Ruhsat", "REJECTED", "Sahte");
        revoked.setRevoked(Boolean.TRUE);
        assertThat(PartnerDecisionListener.decisionText(revoked, "")[0]).isEqualTo("Belgenizin onayı geri alındı: Ruhsat");
        assertThat(PartnerDecisionListener.decisionText(decision("DOCUMENT", "Ruhsat", "REJECTED", "x"), "")[0]).isEqualTo("Belgeniz reddedildi: Ruhsat");
        String[] approved = PartnerDecisionListener.decisionText(decision("ORGANIZATION", "A", "APPROVED", null), "https://w.test");
        assertThat(PartnerDecisionListener.decisionText(decision("ORGANIZATION", "A", "RETURNED", "Eksik"), "https://w.test")[1])
                .endsWith("https://w.test/isletme/basvuru");
        PartnerEvent carDoc = decision("DOCUMENT", "Araç ruhsatı", "APPROVED", null);
        carDoc.setSource("car-rental-service");
        assertThat(PartnerDecisionListener.decisionText(carDoc, "https://w.test")[1]).endsWith("https://w.test/partner/car/documents");
        carDoc.setLink("/partner/bus/documents");
        assertThat(PartnerDecisionListener.decisionText(carDoc, "https://w.test")[1]).endsWith("https://w.test/partner/bus/documents");
        assertThat(approved[1]).doesNotContain("Açıklama").contains("https://w.test/partner");
    }

    @Test
    void licenceDecisionGoesToTheCustomerByMailAndAppList() {
        UUID user = UUID.randomUUID();
        when(crm.getById(user)).thenReturn(new CrmServiceClient.CustomerLookupResponse(true,
                new CrmServiceClient.CustomerDto(user, "Ada", "Yılmaz", "ada@x.test", "5551112233")));
        PartnerEvent e = new PartnerEvent();
        e.setEventType("LICENCE_DECIDED");
        e.setUserId(user);
        e.setDecision("REJECTED");
        e.setReason("Fotoğraf bulanık");
        handle(e);

        List<NotificationRequest> out = sent();
        assertThat(out).extracting(NotificationRequest::type).containsExactly(NotificationType.EMAIL, NotificationType.PUSH);
        assertThat(out).allSatisfy(m -> {
            assertThat(m.subject()).isEqualTo("Ehliyetiniz onaylanmadı");
            assertThat(m.customerId()).isEqualTo(user);
            assertThat(m.body()).doesNotContain("5551112233");
        });
        assertThat(out.get(0).body()).contains("Açıklama: Fotoğraf bulanık").contains("https://waylo.test/profile");
        verifyNoInteractions(auth);
    }
}
