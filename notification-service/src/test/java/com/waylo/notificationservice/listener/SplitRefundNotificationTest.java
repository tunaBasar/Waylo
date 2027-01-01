package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.dto.NotificationRequest;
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
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** PERSONA-FIXES-CONTRACT.md 12.11: every payer of a split order hears about his own refund, the owner's mail lists the shares. */
class SplitRefundNotificationTest {

    private final ProcessedEventRepository processed = mock(ProcessedEventRepository.class);
    private final CrmServiceClient crm = mock(CrmServiceClient.class);
    private final NotificationService notifications = mock(NotificationService.class);
    private final Acknowledgment ack = mock(Acknowledgment.class);
    private final UUID owner = UUID.randomUUID();
    private final UUID friend = UUID.randomUUID();
    private final UUID orderId = UUID.randomUUID();

    private SplitRefundListener listener() { return new SplitRefundListener(processed, crm, notifications, null); }

    private static ConsumerRecord<String, Object> rec(Object v) { return new ConsumerRecord<>("order-events", 0, 0L, "k", v); }

    private void emailFound(UUID id, String email) {
        when(crm.getById(id)).thenReturn(new CrmServiceClient.CustomerLookupResponse(true,
                new CrmServiceClient.CustomerDto(id, "A", "B", email, null)));
    }

    private OrderEvent cancelled(List<OrderEvent.PayerRefund> payers) {
        OrderEvent e = new OrderEvent();
        e.setEventId(UUID.randomUUID().toString());
        e.setEventType("ORDER_CANCELLED");
        e.setOrderId(orderId);
        e.setCustomerId(owner);
        e.setPaid(true);
        e.setCurrency("TRY");
        e.setRefundAmount(new BigDecimal("2000.00"));
        e.setPayerRefunds(payers);
        return e;
    }

    private List<OrderEvent.PayerRefund> twoPayers() {
        return List.of(new OrderEvent.PayerRefund(owner, "Gamze Ö.", new BigDecimal("1000.00")),
                new OrderEvent.PayerRefund(friend, "Ahmet D.", new BigDecimal("1000.00")));
    }

    @Test
    void everyPayerGetsHisOwnMailAndPush_withHisAmount() {
        emailFound(owner, "owner@example.test");
        emailFound(friend, "friend@example.test");

        listener().handle(rec(cancelled(twoPayers())), ack);

        ArgumentCaptor<NotificationRequest> sent = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications, times(4)).send(sent.capture());
        for (UUID payer : List.of(owner, friend)) {
            List<NotificationRequest> own = sent.getAllValues().stream().filter(r -> r.customerId().equals(payer)).toList();
            assertThat(own).extracting(NotificationRequest::type).containsExactlyInAnyOrder(NotificationType.EMAIL, NotificationType.PUSH);
            assertThat(own).allSatisfy(r -> {
                assertThat(r.subject()).isEqualTo("Payınızdan iade yapıldı");
                assertThat(r.body()).startsWith("Payınızdan ₺1.000,00 iade edildi. "
                        + "Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.");
            });
        }
        assertThat(sent.getAllValues().stream().filter(r -> r.type() == NotificationType.EMAIL))
                .allSatisfy(r -> assertThat(r.body()).contains("Sipariş no: #" + orderId.toString().substring(0, 8)).doesNotContain(orderId.toString()));
        verify(processed, times(2)).save(any());
        verify(ack).acknowledge();
    }

    @Test
    void aPayerAlreadyNotified_isSkipped_andAPayerWithoutAmountGetsNothing() {
        when(processed.existsByEventIdAndConsumerGroup(anyString(), eq(SplitRefundListener.GROUP))).thenReturn(true, false);
        emailFound(friend, "friend@example.test");
        listener().handle(rec(cancelled(List.of(twoPayers().get(0), twoPayers().get(1),
                new OrderEvent.PayerRefund(UUID.randomUUID(), "Ece K.", BigDecimal.ZERO)))), ack);
        verify(notifications, times(2)).send(any());
        verify(notifications, never()).send(argThat(r -> r.customerId().equals(owner)));
    }

    @Test
    void singlePayerOrder_andUnpaidCancel_sendNothingHere() {
        listener().handle(rec(cancelled(null)), ack);
        listener().handle(rec(cancelled(List.of())), ack);
        OrderEvent unpaid = cancelled(twoPayers());
        unpaid.setPaid(false);
        listener().handle(rec(unpaid), ack);
        verifyNoInteractions(notifications);
        verify(ack, times(3)).acknowledge();
    }

    @Test
    void ownerMail_listsTheShares_singlePayerMailUnchanged() {
        String body = OrderEventListener.refundBody(cancelled(twoPayers()));
        assertThat(body).contains("₺2.000,00 iade edildi: Gamze Ö. ₺1.000,00, Ahmet D. ₺1.000,00. "
                + "Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.");
        String single = OrderEventListener.refundBody(cancelled(null));
        assertThat(single).contains("₺2.000,00 iade edildi. Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.");
        assertThat(single).doesNotContain("Gamze");
    }
}
