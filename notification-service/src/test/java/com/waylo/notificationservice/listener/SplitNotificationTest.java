package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.FriendEvent;
import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.kafka.support.Acknowledgment;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class SplitNotificationTest {

    private final ProcessedEventRepository processed = mock(ProcessedEventRepository.class);
    private final CrmServiceClient crm = mock(CrmServiceClient.class);
    private final NotificationService notifications = mock(NotificationService.class);
    private final Acknowledgment ack = mock(Acknowledgment.class);
    private final UUID recipient = UUID.randomUUID();
    private final UUID orderId = UUID.randomUUID();

    private OrderEventListener orders() { return new OrderEventListener(processed, crm, notifications, null, "https://waylo.test/", null, null); }
    private FriendEventListener friends() { return new FriendEventListener(processed, crm, notifications, "https://waylo.test/", null); }

    private static ConsumerRecord<String, Object> rec(String topic, Object v) { return new ConsumerRecord<>(topic, 0, 0L, "k", v); }

    private void emailFound(UUID id) {
        when(crm.getById(id)).thenReturn(new CrmServiceClient.CustomerLookupResponse(true,
                new CrmServiceClient.CustomerDto(id, "A", "B", "c@example.test", null)));
    }

    private OrderEvent split(String type) {
        OrderEvent e = new OrderEvent();
        e.setEventType(type);
        e.setOrderId(orderId);
        e.setCustomerId(UUID.randomUUID());
        e.setRecipientId(recipient);
        e.setCurrency("TRY");
        return e;
    }

    @Test
    void invited_sendsEmailAndPushWithAmountAndDeadline() {
        OrderEvent e = split("SPLIT_INVITED");
        e.setOwnerDisplayName("Ece K.");
        e.setShareAmount(new BigDecimal("1250"));
        e.setDeadlineAt("2026-11-30T12:00:00Z");
        emailFound(recipient);

        orders().handleOrderEvent(rec("order-events", e), ack);

        ArgumentCaptor<NotificationRequest> c = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications, times(2)).send(c.capture());
        NotificationRequest mail = c.getAllValues().get(0);
        assertThat(mail.type()).isEqualTo(NotificationType.EMAIL);
        assertThat(mail.customerId()).isEqualTo(recipient);
        assertThat(mail.body()).startsWith("Ece K. hesabı sizinle bölüşmek istiyor: payınız 1.250,00 TL, son gün 30.11.2026 15:00 saatine kadar");
        assertThat(c.getAllValues().get(1).type()).isEqualTo(NotificationType.PUSH);
        verify(processed).save(any());
        verify(ack).acknowledge();
    }

    @Test
    void consentCode_onlyInRecipientsNotification_andNotInToString() {
        OrderEvent e = split("SPLIT_CONSENT_CODE");
        e.setPayerDisplayName("Ali Y.");
        e.setConsentCode("493817");
        emailFound(recipient);

        orders().handleOrderEvent(rec("order-events", e), ack);

        ArgumentCaptor<NotificationRequest> c = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications, times(2)).send(c.capture());
        assertThat(c.getAllValues()).allSatisfy(r -> {
            assertThat(r.customerId()).isEqualTo(recipient);
            assertThat(r.body()).isEqualTo("Ali Y. sizin payınızı ödemek istiyor. Onaylıyorsanız bu kodu ona söyleyin: 493817. Kod 10 dakika geçerli.");
        });
        assertThat(e.toString()).doesNotContain("493817");
    }

    @Test
    void duplicateEvent_isSkipped() {
        OrderEvent e = split("SPLIT_COMPLETED");
        when(processed.existsByEventIdAndConsumerGroup(e.getEventId(), "notification-service")).thenReturn(true);

        orders().handleOrderEvent(rec("order-events", e), ack);

        verifyNoInteractions(notifications);
        verify(ack).acknowledge();
    }

    @Test
    void expired_withRecipientList_notifiesEveryoneWithRefundNote() {
        UUID other = UUID.randomUUID();
        OrderEvent e = split("SPLIT_EXPIRED");
        e.setRecipientId(null);
        e.setRecipientIds(List.of(recipient, other));
        emailFound(recipient);
        emailFound(other);

        orders().handleOrderEvent(rec("order-events", e), ack);

        ArgumentCaptor<NotificationRequest> c = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications, times(4)).send(c.capture());
        assertThat(c.getAllValues().get(0).body()).contains("tamamı iade edilir");
        verify(processed, times(2)).save(any());
    }

    @Test
    void otherOrderEventsAndUnknownSplitTypes_sendNothingSplitRelated() {
        orders().handleOrderEvent(rec("order-events", split("SPLIT_SOMETHING_ELSE")), ack);
        verifyNoInteractions(notifications);
    }

    @Test
    void declined_namesTheParticipant() {
        OrderEvent e = split("SPLIT_SHARE_DECLINED");
        e.setParticipantDisplayName("Can T.");
        String[] t = SplitTexts.build(e, "https://waylo.test");
        assertThat(t[1]).startsWith("Can T. hesap payını reddetti");
    }

    @Test
    void friendRequested_notifiesAddresseeOnce() {
        FriendEvent e = new FriendEvent();
        e.setEventType("FRIEND_REQUESTED");
        e.setRecipientId(recipient);
        e.setActorDisplayName("Ece K.");
        emailFound(recipient);

        friends().handleFriendEvent(rec("friend-events", e), ack);

        ArgumentCaptor<NotificationRequest> c = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications, times(2)).send(c.capture());
        assertThat(c.getAllValues().get(0).subject()).isEqualTo("Yeni arkadaşlık isteği");
        assertThat(c.getAllValues().get(0).body()).contains("Ece K. size arkadaşlık isteği gönderdi");
        verify(processed).save(any());
    }

    @Test
    void friendAccepted_andDuplicate() {
        FriendEvent e = new FriendEvent();
        e.setEventType("FRIEND_ACCEPTED");
        e.setRecipientId(recipient);
        e.setActorDisplayName("Can T.");
        when(processed.existsByEventIdAndConsumerGroup(e.getEventId(), "notification-service")).thenReturn(true);

        friends().handleFriendEvent(rec("friend-events", e), ack);

        verifyNoInteractions(notifications);
        assertThat(FriendEventListener.text(e, null)[0]).isEqualTo("Arkadaşlık isteğiniz kabul edildi");
    }
}
