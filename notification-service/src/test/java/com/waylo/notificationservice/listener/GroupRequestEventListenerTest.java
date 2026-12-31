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
}
