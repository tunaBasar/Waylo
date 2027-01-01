package com.waylo.notificationservice.service;

import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.Notification;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.listener.OrderEventListener;
import com.waylo.notificationservice.listener.SplitRefundListener;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.kafka.support.Acknowledgment;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

/**
 * D139 (y5, order 3b7797e2): the bus company cancelled the trip and the bell showed two entries, a short one without the
 * reason (PUSH row: first line + amount) and the mail row (its first line differed, so the rows were not merged).
 * One cancelled item gives exactly one mail and one bell entry, and that entry keeps the company's reason.
 */
class OneCancelOneMessageTest {

    private final ProcessedEventRepository processed = mock(ProcessedEventRepository.class);
    private final CrmServiceClient crm = mock(CrmServiceClient.class);
    private final NotificationService notifications = mock(NotificationService.class);
    private final UUID customer = UUID.randomUUID();
    private final UUID orderId = UUID.fromString("3b7797e2-f8aa-450b-a43b-e9e54ffb7fd9");

    private OrderEvent busCancelled() {
        OrderEvent e = new OrderEvent();
        e.setEventId(UUID.randomUUID().toString());
        e.setEventType("ORDER_CANCELLED");
        e.setOrderId(orderId);
        e.setCustomerId(customer);
        e.setPaid(true);
        e.setCurrency("TRY");
        e.setRefundAmount(new BigDecimal("2000.00"));
        e.setCancelReason("Mavi Hat 20.01.2027 21:30 seferini iptal etti, ödemeniz iade edildi.\nFirmanın açıklaması: Araç arızası");
        e.setCancelledBy("SELLER");
        e.setOrderActive(true);
        e.setItems(List.of(new OrderEvent.Item("BUS", "Ankara - İzmir, koltuk 11, 12", "2027-01-20T21:30:00+03:00", null,
                new BigDecimal("2000.00"), UUID.randomUUID(), new BigDecimal("2000.00"), null, null, null, null, null, null, null,
                null, null, null, null, null, null)));
        return e;
    }

    private static Notification row(NotificationRequest r, Instant at) {
        Notification n = new Notification();
        n.setCustomerId(r.customerId());
        n.setBookingId(r.bookingId());
        n.setType(r.type());
        n.setSubject(r.subject());
        n.setBody(r.body());
        n.setCreatedAt(at);
        return n;
    }

    @Test
    void aBusCarrierCancel_givesOneMailAndOneBellEntry_withTheReason() {
        when(crm.getById(customer)).thenReturn(new CrmServiceClient.CustomerLookupResponse(true,
                new CrmServiceClient.CustomerDto(customer, "Okan", "Y", "okan@example.test", null)));
        OrderEvent e = busCancelled();
        ConsumerRecord<String, Object> rec = new ConsumerRecord<>("order-events", 0, 0L, "k", e);

        new OrderEventListener(processed, crm, notifications, null, "https://w.test", null, null).handleOrderEvent(rec, mock(Acknowledgment.class));
        new SplitRefundListener(processed, crm, notifications, null).handle(rec, mock(Acknowledgment.class));

        ArgumentCaptor<NotificationRequest> sent = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications, times(2)).send(sent.capture());
        assertThat(sent.getAllValues()).extracting(NotificationRequest::type)
                .containsExactlyInAnyOrder(NotificationType.EMAIL, NotificationType.PUSH);

        Instant t = Instant.parse("2027-01-01T02:14:00Z");
        List<Notification> inbox = NotificationServiceImpl.inboxRows(List.of(
                row(sent.getAllValues().get(0), t), row(sent.getAllValues().get(1), t.plusSeconds(1))));
        assertThat(inbox).hasSize(1);
        assertThat(inbox.get(0).getType()).isEqualTo(NotificationType.PUSH);
        assertThat(inbox.get(0).getBody()).contains("Mavi Hat").contains("₺2.000,00 iade edildi.")
                .contains("Firmanın açıklaması: Araç arızası").endsWith("Aynı güzergâhta başka sefer bulabilirsiniz.");
        NotificationRequest mail = sent.getAllValues().stream().filter(r -> r.type() == NotificationType.EMAIL).findFirst().orElseThrow();
        assertThat(mail.body()).contains("\n\nŞimdi ne yapabilirsiniz?\n- Aynı güzergâhta başka sefer bulabilirsiniz.\n- Siparişinizdeki diğer hizmetler geçerli.")
                .contains("Siparişinizi görün: https://w.test/orders").contains("₺2.000,00 iade edildi.");
    }

    @Test
    void theCustomersOwnCancel_hasNoNextStepBlock() {
        OrderEvent e = busCancelled();
        e.setCancelledBy(null);
        e.setCancelReason(null);
        assertThat(OrderEventListener.nextStepsMail(e, com.waylo.notificationservice.text.MailText.TR, "https://w.test")).isEmpty();
        assertThat(OrderEventListener.withNextStep("x", e, com.waylo.notificationservice.text.MailText.TR)).isEqualTo("x");
    }

    @Test
    void twoDifferentEventsOfOneOrder_stayTwoEntries() {
        Instant t = Instant.parse("2027-01-01T02:14:00Z");
        Notification mail = new Notification();
        mail.setBookingId(orderId); mail.setType(NotificationType.EMAIL); mail.setSubject("S"); mail.setBody("A satırı\nx"); mail.setCreatedAt(t);
        Notification push = new Notification();
        push.setBookingId(orderId); push.setType(NotificationType.PUSH); push.setSubject("S"); push.setBody("B satırı"); push.setCreatedAt(t);
        assertThat(NotificationServiceImpl.inboxRows(List.of(mail, push))).hasSize(2);
    }
}
