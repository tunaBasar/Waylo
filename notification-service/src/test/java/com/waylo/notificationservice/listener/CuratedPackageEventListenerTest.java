package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.AuthOrganizationClient;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.CuratedPackageReviewedEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.common.header.internals.RecordHeaders;
import org.apache.kafka.common.record.TimestampType;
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

class CuratedPackageEventListenerTest {

    private final ProcessedEventRepository processed = mock(ProcessedEventRepository.class);
    private final AuthOrganizationClient auth = mock(AuthOrganizationClient.class);
    private final NotificationService notifications = mock(NotificationService.class);
    private final Acknowledgment ack = mock(Acknowledgment.class);
    private final CuratedPackageEventListener listener =
            new CuratedPackageEventListener(processed, auth, notifications, "https://waylo.test/", Duration.ofHours(24));
    private final UUID org = UUID.randomUUID();
    private final UUID pkg = UUID.randomUUID();

    private CuratedPackageReviewedEvent event(String decision, String reason) {
        CuratedPackageReviewedEvent e = new CuratedPackageReviewedEvent();
        e.setPackageId(pkg);
        e.setOrganizationId(org);
        e.setTitle("Antalya hafta sonu");
        e.setDecision(decision);
        e.setReason(reason);
        return e;
    }

    private static ConsumerRecord<String, Object> rec(Object v, long ts) {
        return new ConsumerRecord<>("curated-package-events", 0, 0L, ts, TimestampType.CREATE_TIME,
                0, 0, "k", v, new RecordHeaders(), java.util.Optional.empty());
    }

    private void handle(CuratedPackageReviewedEvent e) { listener.handle(rec(e, System.currentTimeMillis()), ack); }

    private NotificationRequest sent() {
        ArgumentCaptor<NotificationRequest> c = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications).send(c.capture());
        return c.getValue();
    }

    @Test
    void publishedMailsTheContactsWithSubjectBodyAndLink() {
        when(auth.contactsWithManagers(org, true)).thenReturn(new AuthOrganizationClient.OrganizationContacts(List.of("sahip@otel.test")));
        handle(event("PUBLISHED", null));
        NotificationRequest r = sent();
        assertThat(r.recipient()).isEqualTo("sahip@otel.test");
        assertThat(r.subject()).isEqualTo("Paketiniz yayında: Antalya hafta sonu");
        assertThat(r.body()).contains("“Antalya hafta sonu” paketiniz Waylo ekibi tarafından onaylandı ve müşterilere açıldı.")
                .contains("Paketlerim sayfasından yönetebilirsiniz.")
                .endsWith("Paketi görüntüle: https://waylo.test/partner/packages/" + pkg);
        verify(processed).save(any());
        verify(ack).acknowledge();
    }

    @Test
    void rejectedAddsAPeriodOnlyWhenTheReasonHasNone() {
        when(auth.contactsWithManagers(org, true)).thenReturn(new AuthOrganizationClient.OrganizationContacts(List.of("a@otel.test")));
        handle(event("REJECTED", "Açıklama eksik"));
        NotificationRequest r = sent();
        assertThat(r.subject()).isEqualTo("Paketiniz onaylanmadı: Antalya hafta sonu");
        assertThat(r.body()).contains("Gerekçe: Açıklama eksik. Paketi düzenleyip yeniden incelemeye gönderebilirsiniz.");
    }

    @Test
    void reasonEndingWithPunctuationGetsNoExtraPeriod() {
        assertThat(CuratedPackageEventListener.reason("Eksik bilgi!")).isEqualTo("Eksik bilgi!");
        assertThat(CuratedPackageEventListener.reason("Neden?")).isEqualTo("Neden?");
        assertThat(CuratedPackageEventListener.reason("Bitti.")).isEqualTo("Bitti.");
        assertThat(CuratedPackageEventListener.reason("Bitti")).isEqualTo("Bitti.");
    }

    @Test
    void takenDownUsesItsOwnTexts() {
        when(auth.contactsWithManagers(org, true)).thenReturn(new AuthOrganizationClient.OrganizationContacts(List.of("a@otel.test")));
        handle(event("TAKEN_DOWN", "Fiyat uyumsuz."));
        NotificationRequest r = sent();
        assertThat(r.subject()).isEqualTo("Paketiniz yayından kaldırıldı: Antalya hafta sonu");
        assertThat(r.body()).contains("yayından kaldırıldı. Gerekçe: Fiyat uyumsuz. Paketi düzenleyip");
    }

    @Test
    void alreadyProcessedEventSendsNothing() {
        when(processed.existsByEventIdAndConsumerGroup(any(), eq(CuratedPackageEventListener.GROUP))).thenReturn(true);
        handle(event("PUBLISHED", null));
        verifyNoInteractions(notifications, auth);
        verify(ack).acknowledge();
    }

    @Test
    void oldEventIsSkippedButMarkedProcessed() {
        listener.handle(rec(event("PUBLISHED", null), System.currentTimeMillis() - 48L * 3600_000), ack);
        verifyNoInteractions(notifications, auth);
        verify(processed).save(any());
        verify(ack).acknowledge();
    }

    @Test
    void unknownDecisionAndLookupFailureNeverFailTheEvent() {
        handle(event("SOMETHING", null));
        verifyNoInteractions(notifications, auth);
        when(auth.contactsWithManagers(org, true)).thenThrow(new RuntimeException("auth down"));
        handle(event("PUBLISHED", null));
        verifyNoInteractions(notifications);
        verify(ack, times(2)).acknowledge();
    }
}
