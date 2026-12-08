package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.AuthOrganizationClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.PayoutRequestedEvent;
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
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PaymentEventListenerPayoutRequestedTest {

    ProcessedEventRepository processed = mock(ProcessedEventRepository.class);
    NotificationService notifications = mock(NotificationService.class);
    AuthOrganizationClient orgClient = mock(AuthOrganizationClient.class);
    Acknowledgment ack = mock(Acknowledgment.class);
    UUID orgId = UUID.randomUUID();
    UUID payoutId = UUID.randomUUID();

    private PaymentEventListener listener(String adminEmails) {
        return new PaymentEventListener(processed, notifications, orgClient, adminEmails, "https://waylo.test/");
    }

    private static ConsumerRecord<String, Object> rec(Object v) { return new ConsumerRecord<>("payment-events", 0, 0L, "k", v); }

    private PayoutRequestedEvent event(String orgName) {
        PayoutRequestedEvent e = new PayoutRequestedEvent();
        e.setPayoutId(payoutId);
        e.setOrganizationId(orgId);
        e.setOrganizationName(orgName);
        e.setAmount(new BigDecimal("5000"));
        e.setCurrency("TRY");
        return e;
    }

    @Test
    void noRecipients_sendsNothing_butRecordsAndAcks() {
        when(processed.existsByEventIdAndConsumerGroup(any(), any())).thenReturn(false);
        listener("  , ").handlePaymentEvent(rec(event("Deniz Otel")), ack);

        verify(notifications, never()).send(any());
        verify(processed).save(any());
        verify(ack).acknowledge();
    }

    @Test
    void oneRecipient_getsTurkishMailWithAmountAndAdminLink() {
        when(processed.existsByEventIdAndConsumerGroup(any(), any())).thenReturn(false);
        listener("admin@waylo.com").handlePaymentEvent(rec(event("Deniz Otel")), ack);

        ArgumentCaptor<NotificationRequest> req = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications).send(req.capture());
        NotificationRequest r = req.getValue();
        assertThat(r.type()).isEqualTo(NotificationType.EMAIL);
        assertThat(r.recipient()).isEqualTo("admin@waylo.com");
        assertThat(r.subject()).isEqualTo("Yeni hakediş talebi");
        assertThat(r.body()).contains("Deniz Otel").contains("5.000,00 TL").contains("https://waylo.test/admin/payouts");
        verify(processed).save(any());
        verify(ack).acknowledge();
    }

    @Test
    void twoRecipients_getOneMailEach() {
        when(processed.existsByEventIdAndConsumerGroup(any(), any())).thenReturn(false);
        listener("a@waylo.com, b@waylo.com,a@waylo.com").handlePaymentEvent(rec(event("Deniz Otel")), ack);

        ArgumentCaptor<NotificationRequest> req = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications, times(2)).send(req.capture());
        List<String> to = req.getAllValues().stream().map(NotificationRequest::recipient).toList();
        assertThat(to).containsExactly("a@waylo.com", "b@waylo.com");
    }

    @Test
    void missingOrganizationName_isLookedUp() {
        when(processed.existsByEventIdAndConsumerGroup(any(), any())).thenReturn(false);
        when(orgClient.organization(orgId)).thenReturn(new AuthOrganizationClient.OrganizationDetail(orgId, "Mavi Araç"));
        listener("admin@waylo.com").handlePaymentEvent(rec(event(null)), ack);

        ArgumentCaptor<NotificationRequest> req = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications).send(req.capture());
        assertThat(req.getValue().body()).contains("Mavi Araç");
    }

    @Test
    void duplicateEvent_isIgnored() {
        when(processed.existsByEventIdAndConsumerGroup(any(), any())).thenReturn(true);
        listener("admin@waylo.com").handlePaymentEvent(rec(event("Deniz Otel")), ack);

        verify(notifications, never()).send(any());
        verify(processed, never()).save(any());
        verify(ack).acknowledge();
    }
}
