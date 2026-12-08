package com.waylo.packagebookingservice.listener;

import com.waylo.packagebookingservice.dto.FlightAffectedItem;
import com.waylo.packagebookingservice.event.FlightCancelledEvent;
import com.waylo.packagebookingservice.service.FlightCarrierCancelService;
import com.waylo.packagebookingservice.service.OrderService;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** FLIGHT-AGENT-CONTRACT.md 1.4: flight-service cancel refunds fare and fee of every paid order with that flight, once per order. */
class FlightCancelledListenerTest {

    private final OrderService orders = mock(OrderService.class);
    private final FlightCarrierCancelService cancel = mock(FlightCarrierCancelService.class);
    private final FlightCancelledListener listener = new FlightCancelledListener(orders, cancel);

    @Test
    void eachAffectedOrderOnce() {
        UUID o1 = UUID.randomUUID(), o2 = UUID.randomUUID();
        when(orders.findAffectedFlightItems("TK100", LocalDate.of(2027, 1, 10))).thenReturn(List.of(
                new FlightAffectedItem(UUID.randomUUID(), o1, UUID.randomUUID()),
                new FlightAffectedItem(UUID.randomUUID(), o1, UUID.randomUUID()),
                new FlightAffectedItem(UUID.randomUUID(), o2, UUID.randomUUID())));

        listener.handle(new FlightCancelledEvent(UUID.randomUUID(), "TK100", Instant.parse("2027-01-10T06:30:00Z")));

        verify(cancel).cancel(o1, "TK100", FlightCancelledListener.REASON);
        verify(cancel).cancel(o2, "TK100", FlightCancelledListener.REASON);
        verifyNoMoreInteractions(cancel);
    }

    @Test
    void noFlightNumberNothingHappens() {
        listener.handle(new FlightCancelledEvent(UUID.randomUUID(), " ", null));
        verifyNoInteractions(orders, cancel);
    }

    @Test
    void failurePropagatesForRetry() {
        UUID o1 = UUID.randomUUID();
        when(orders.findAffectedFlightItems(any(), any())).thenReturn(List.of(new FlightAffectedItem(UUID.randomUUID(), o1, UUID.randomUUID())));
        doThrow(new IllegalStateException("payment down")).when(cancel).cancel(any(), any(), any());

        org.assertj.core.api.Assertions.assertThatThrownBy(() -> listener.handle(new FlightCancelledEvent(UUID.randomUUID(), "TK1", null)))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void untypedOrIgnoredValuesAreAckedWithoutAction() {
        for (Object value : new Object[]{java.util.Map.of("flightNumber", "TK100"),
                com.waylo.packagebookingservice.config.SkipUnknownTypeJsonDeserializer.IGNORED, null}) {
            org.springframework.kafka.support.Acknowledgment ack = mock(org.springframework.kafka.support.Acknowledgment.class);
            listener.onFlightEvent(new org.apache.kafka.clients.consumer.ConsumerRecord<>("flight-events", 0, 0L, "k", value), ack);
            verify(ack).acknowledge();
        }
        verifyNoInteractions(orders, cancel);
    }
}
