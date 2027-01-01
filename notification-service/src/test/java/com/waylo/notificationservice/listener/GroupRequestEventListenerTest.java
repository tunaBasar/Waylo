package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.GroupRequestUpdatedEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class GroupRequestEventListenerTest {

    private static GroupRequestUpdatedEvent event(String kind) {
        GroupRequestUpdatedEvent e = new GroupRequestUpdatedEvent();
        e.setRequestId(UUID.fromString("00000000-0000-0000-0000-000000000001"));
        e.setCustomerId(UUID.randomUUID());
        e.setOrganizationName("Atatürk Lisesi");
        e.setKind(kind);
        return e;
    }

    @Test
    void offered_mail_links_the_request_page_and_accepted_says_no_payment_now() {
        String b = GroupRequestEventListener.body(event("OFFERED"), "https://waylo.test/");
        assertThat(b).contains("Kurum: Atatürk Lisesi").endsWith("https://waylo.test/kurumsal/talepler/00000000-0000-0000-0000-000000000001");
        assertThat(GroupRequestEventListener.body(event("ACCEPTED"), "")).contains("Ödeme bu aşamada alınmaz");
        assertThat(GroupRequestEventListener.subject("OFFERED")).isEqualTo("Grup teklifiniz hazır");
        assertThat(GroupRequestEventListener.subject("UNKNOWN")).isNull();
    }

    @Test
    void sends_once_per_event() {
        ProcessedEventRepository processed = mock(ProcessedEventRepository.class);
        CrmServiceClient crm = mock(CrmServiceClient.class);
        NotificationService notifications = mock(NotificationService.class);
        CrmServiceClient.CustomerLookupResponse resp = new CrmServiceClient.CustomerLookupResponse(true,
                new CrmServiceClient.CustomerDto(UUID.randomUUID(), "Ayşe", "Y", "ayse@okul.k12.tr", null));
        when(crm.getById(any())).thenReturn(resp);
        GroupRequestEventListener l = new GroupRequestEventListener(processed, crm, notifications, "https://waylo.test", null);
        GroupRequestUpdatedEvent e = event("RECEIVED");
        l.handleUpdated(e);
        ArgumentCaptor<NotificationRequest> sent = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications).send(sent.capture());
        assertThat(sent.getValue().subject()).isEqualTo("Grup talebinizi aldık");
        when(processed.existsByEventIdAndConsumerGroup(e.getEventId(), "notification-service")).thenReturn(true);
        l.handleUpdated(e);
        verify(notifications, times(1)).send(any());
    }

    @Test
    void offered_mail_holds_the_offer_itself() {
        GroupRequestUpdatedEvent e = event("OFFERED");
        e.setOffer(new GroupRequestUpdatedEvent.OfferSummary(2, "2027-02-03",
                java.util.List.of(new GroupRequestUpdatedEvent.OfferLine("Otel 40 oda", 40, new java.math.BigDecimal("104000.00"),
                        new java.math.BigDecimal("93693.69"), new java.math.BigDecimal("9369.37"), new java.math.BigDecimal("936.94"))),
                new java.math.BigDecimal("93693.69"), java.util.List.of(new GroupRequestUpdatedEvent.VatLine(new java.math.BigDecimal("10.00"), new java.math.BigDecimal("9369.37"))),
                new java.math.BigDecimal("936.94"), new java.math.BigDecimal("104000.00"), new java.math.BigDecimal("1300.00"), 80));
        String b = GroupRequestEventListener.body(e, "https://waylo.test");
        assertThat(b).contains("Teklif, sürüm 2").contains("Otel 40 oda, 40 adet").contains("KDV %10:").contains("Konaklama vergisi:")
                .contains("Son geçerlilik günü: 03.02.2027").contains("Kişi başı (80 kişi)").contains("/kurumsal/talepler/");
        // w1-operasyon-4: the line's base and taxes stand under the line
        assertThat(b).contains("Matrah 93.693,69 TL, KDV 9.369,37 TL, konaklama vergisi 936,94 TL");
        assertThat(GroupRequestEventListener.subject("MESSAGE")).isEqualTo("Grup talebinize operasyon ekibinden mesaj var");
    }

    @org.junit.jupiter.api.Test
    void d152StepMailSaysWhichStepIsDone() {
        GroupRequestUpdatedEvent e = new GroupRequestUpdatedEvent();
        e.setKind("STEP");
        e.setStep("DEPOSIT_RECEIVED");
        e.setRequestId(java.util.UUID.randomUUID());
        assertThat(GroupRequestEventListener.subject("STEP")).isEqualTo("Grup talebinizde bir adım tamamlandı");
        assertThat(GroupRequestEventListener.body(e, "https://waylo.test")).contains("Kaporanız operasyon ekibimize ulaştı.")
                .contains("/kurumsal/talepler/");
        assertThat(GroupRequestEventListener.body(e, "https://waylo.test", com.waylo.notificationservice.text.MailText.EN))
                .contains("Our operations team has received your deposit.");
    }
}
