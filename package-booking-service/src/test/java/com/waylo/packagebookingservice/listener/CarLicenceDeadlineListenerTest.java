package com.waylo.packagebookingservice.listener;

import com.waylo.packagebookingservice.event.CarLicenceDeadlineEvent;
import com.waylo.packagebookingservice.service.CarLicenceRefundService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.Test;
import org.springframework.kafka.support.Acknowledgment;

import java.util.UUID;

import static org.mockito.Mockito.*;

/** DECISIONS-3112 2.3: the event is queued and tried once, always acknowledged; other tokens are skipped. */
class CarLicenceDeadlineListenerTest {

    private final CarLicenceRefundService refunds = mock(CarLicenceRefundService.class);
    private final CarLicenceDeadlineListener listener = new CarLicenceDeadlineListener(refunds);

    @Test
    void event_isQueuedThenTried_andAcknowledgedEvenWhenTheRefundMustWait() {
        UUID rental = UUID.randomUUID();
        when(refunds.process(rental)).thenReturn(false);
        Acknowledgment ack = mock(Acknowledgment.class);
        listener.onCarRentalEvent(new ConsumerRecord<>("car-rental-events", 0, 0L, "k",
                new CarLicenceDeadlineEvent("LICENCE_DEADLINE", rental)), ack);
        var o = inOrder(refunds, ack);
        o.verify(refunds).enqueue(rental, "LICENCE_DEADLINE");
        o.verify(refunds).process(rental);
        o.verify(ack).acknowledge();
    }

    @Test
    void otherTokens_areAcknowledgedAndIgnored() {
        Acknowledgment ack = mock(Acknowledgment.class);
        listener.onCarRentalEvent(new ConsumerRecord<>("car-rental-events", 0, 0L, "k",
                com.waylo.packagebookingservice.config.SkipUnknownTypeJsonDeserializer.IGNORED), ack);
        verify(ack).acknowledge();
        verifyNoInteractions(refunds);
    }
}
