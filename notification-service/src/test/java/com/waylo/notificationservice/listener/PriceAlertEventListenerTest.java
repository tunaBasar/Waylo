package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.domain.NotificationType;
import com.waylo.notificationservice.dto.NotificationRequest;
import com.waylo.notificationservice.event.PriceAlertEvent;
import com.waylo.notificationservice.repository.ProcessedEventRepository;
import com.waylo.notificationservice.service.NotificationService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.kafka.support.Acknowledgment;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class PriceAlertEventListenerTest {

    private final ProcessedEventRepository processed = mock(ProcessedEventRepository.class);
    private final NotificationService notifications = mock(NotificationService.class);
    private final Acknowledgment ack = mock(Acknowledgment.class);
    private final PriceAlertEventListener listener = new PriceAlertEventListener(processed, notifications, "https://waylo.test/", null, null);
    private final UUID customer = UUID.randomUUID();

    private PriceAlertEvent event(String vertical, String from, String to, int adults) {
        PriceAlertEvent e = new PriceAlertEvent();
        e.setEventType("PRICE_DROPPED");
        e.setCustomerId(customer);
        e.setAlertId(UUID.randomUUID());
        e.setVertical(vertical);
        e.setOrigin(from);
        e.setDestination(to);
        e.setTravelDate(LocalDate.of(2026, 12, 12));
        e.setAdults(adults);
        e.setOldPrice(new BigDecimal("1650.00"));
        e.setNewPrice(new BigDecimal("1480.00"));
        e.setCurrency("TRY");
        return e;
    }

    private static ConsumerRecord<String, Object> rec(Object v) { return new ConsumerRecord<>("price-alert-events", 0, 0L, "k", v); }

    @Test
    void flight_onePushWithSubjectBodyAndSearchLink() {
        listener.handlePriceAlertEvent(rec(event("FLIGHT", "IST", "AYT", 2)), ack);

        ArgumentCaptor<NotificationRequest> c = ArgumentCaptor.forClass(NotificationRequest.class);
        verify(notifications, times(1)).send(c.capture());
        NotificationRequest n = c.getValue();
        assertThat(n.type()).isEqualTo(NotificationType.PUSH);
        assertThat(n.customerId()).isEqualTo(customer);
        assertThat(n.subject()).isEqualTo("Fiyat düştü: IST → AYT, 12 Aralık");
        assertThat(n.body()).isEqualTo("En düşük fiyat kişi başı 1.650,00 TL'den 1.480,00 TL'ye indi.\n"
                + "https://waylo.test/flights?from=IST&to=AYT&date=2026-12-12&adults=2");
        verify(processed).save(any());
        verify(ack).acknowledge();
    }

    @Test
    void bus_cityNamesAndBusLink() {
        String[] t = PriceAlertEventListener.text(event("BUS", "İstanbul", "Çanakkale", 1), "https://waylo.test");
        assertThat(t[0]).isEqualTo("Fiyat düştü: İstanbul → Çanakkale, 12 Aralık");
        assertThat(t[1]).isEqualTo("En düşük fiyat kişi başı 1.650,00 TL'den 1.480,00 TL'ye indi.\n"
                + "https://waylo.test/bus?from=%C4%B0stanbul&to=%C3%87anakkale&date=2026-12-12");
    }

    @Test
    void duplicateEvent_isNotSentTwice() {
        when(processed.existsByEventIdAndConsumerGroup(anyString(), anyString())).thenReturn(true);
        listener.handlePriceAlertEvent(rec(event("FLIGHT", "IST", "AYT", 1)), ack);
        verifyNoInteractions(notifications);
        verify(processed, never()).save(any());
        verify(ack).acknowledge();
    }

    @Test
    void unknownType_isAckedWithoutNotification() {
        PriceAlertEvent e = event("FLIGHT", "IST", "AYT", 1);
        e.setEventType("PRICE_ROSE");
        listener.handlePriceAlertEvent(rec(e), ack);
        verifyNoInteractions(notifications);
        verify(ack).acknowledge();
    }

    @Test
    void sendFailure_propagatesForRetryAndDlt_noAck() {
        doThrow(new RuntimeException("db down")).when(notifications).send(any());
        assertThatThrownBy(() -> listener.handlePriceAlertEvent(rec(event("FLIGHT", "IST", "AYT", 1)), ack))
                .isInstanceOf(RuntimeException.class);
        verify(processed, never()).save(any());
        verify(ack, never()).acknowledge();
    }
}
