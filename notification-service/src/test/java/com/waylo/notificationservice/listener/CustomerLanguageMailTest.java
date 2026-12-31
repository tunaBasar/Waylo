package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.client.CrmServiceClient;
import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import com.waylo.notificationservice.service.RecipientLanguage;
import com.waylo.notificationservice.text.MailText;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.kafka.support.Acknowledgment;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** DECISIONS-3112 9.3: an English account gets the order mail and push in English, a failed lookup still sends Turkish. */
class CustomerLanguageMailTest {

    private static OrderEvent paid(UUID customer) {
        OrderEvent e = new OrderEvent();
        e.setEventId(UUID.randomUUID().toString());
        e.setEventType("ORDER_PAID");
        e.setOrderId(UUID.fromString("00000000-0000-0000-0000-000000000042"));
        e.setCustomerId(customer);
        e.setCurrency("TRY");
        e.setTotalAmount(new BigDecimal("2400.50"));
        e.setItems(List.of(new OrderEvent.Item("HOTEL", "Deniz Otel, 2 gece", "2027-03-01", "2027-03-03", new BigDecimal("2400.50"),
                null, null, null, null, null, null, null, null, null, null, null, null)));
        return e;
    }

    private static List<NotificationRequest> sent(RecipientLanguage languages, OrderEvent e) {
        ProcessedEventRepository processed = mock(ProcessedEventRepository.class);
        CrmServiceClient crm = mock(CrmServiceClient.class);
        when(crm.getById(any())).thenReturn(new CrmServiceClient.CustomerLookupResponse(true,
                new CrmServiceClient.CustomerDto(e.getCustomerId(), "A", "B", "a@waylo.dev", null)));
        NotificationService notifications = mock(NotificationService.class);
        new OrderEventListener(processed, crm, notifications, null, "https://waylo.test/", languages)
                .handleOrderEvent(new ConsumerRecord<>("order-events", 0, 0, null, e), mock(Acknowledgment.class));
        ArgumentCaptor<NotificationRequest> c = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications, times(2)).send(c.capture());
        return c.getAllValues();
    }

    @Test
    void englishAccount() {
        UUID customer = UUID.randomUUID();
        RecipientLanguage languages = mock(RecipientLanguage.class);
        when(languages.of(customer)).thenReturn(MailText.EN);
        List<NotificationRequest> r = sent(languages, paid(customer));
        NotificationRequest mail = r.stream().filter(n -> n.type() == NotificationType.EMAIL).findFirst().orElseThrow();
        assertThat(mail.subject()).isEqualTo("Your order is confirmed");
        assertThat(mail.language()).isEqualTo("en");
        assertThat(mail.body())
                .startsWith("Your order is confirmed. Order no: 00000000-0000-0000-0000-000000000042\n")
                .contains("(01/03/2027 - 03/03/2027): ₺2,400.50")
                .contains("Total: ₺2,400.50")
                .contains("Your QR code is on the My trips page.")
                .contains("To see your order: https://waylo.test/orders")
                .doesNotContain("Siparişiniz");
        NotificationRequest push = r.stream().filter(n -> n.type() == NotificationType.PUSH).findFirst().orElseThrow();
        assertThat(push.body()).isEqualTo("Your order is confirmed. Order no: 00000000-0000-0000-0000-000000000042");
    }

    @Test
    void lookupDownMeansTurkishAndTheMailStillGoesOut() {
        UUID customer = UUID.randomUUID();
        com.waylo.notificationservice.client.AuthUserClient auth = mock(com.waylo.notificationservice.client.AuthUserClient.class);
        when(auth.language(any())).thenThrow(new IllegalStateException("auth down"));
        List<NotificationRequest> r = sent(new RecipientLanguage(auth), paid(customer));
        NotificationRequest mail = r.stream().filter(n -> n.type() == NotificationType.EMAIL).findFirst().orElseThrow();
        assertThat(mail.subject()).isEqualTo("Siparişiniz onaylandı");
        assertThat(mail.language()).isNull();
        assertThat(mail.body()).contains("Toplam: 2.400,50 TL");
    }

    @Test
    void cancellationAndRefundUseTheSameEnglishAsTheWeb() {
        OrderEvent e = paid(UUID.randomUUID());
        e.setEventType("ORDER_CANCELLED");
        e.setPaid(true);
        e.setRefundAmount(new BigDecimal("5800"));
        String body = OrderEventListener.refundBody(e, MailText.EN);
        assertThat(OrderEventListener.cancelSubject(e, MailText.EN)).isEqualTo("Your order was cancelled");
        assertThat(body).contains("₺5,800.00 was refunded. Depending on your bank it can take a few working days to appear on your card.");
        // Turkish stays byte for byte
        assertThat(OrderEventListener.refundBody(e)).contains("₺5.800,00 iade edildi. Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.");
    }

    @Test
    void companyMailsStayTurkish() {
        // the partner order mail takes no language: it is built with the Turkish helpers only
        assertThat(PartnerEventListener.class.getDeclaredConstructors()[0].getParameterTypes())
                .doesNotContain(RecipientLanguage.class);
        assertThat(PaymentEventListener.class.getDeclaredConstructors()[0].getParameterTypes())
                .doesNotContain(RecipientLanguage.class);
        assertThat(CuratedPackageEventListener.class.getDeclaredConstructors()[0].getParameterTypes())
                .doesNotContain(RecipientLanguage.class);
    }
}
