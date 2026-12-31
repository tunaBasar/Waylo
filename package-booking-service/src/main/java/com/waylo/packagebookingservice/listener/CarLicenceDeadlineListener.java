package com.waylo.packagebookingservice.listener;

import com.waylo.packagebookingservice.event.CarLicenceDeadlineEvent;
import com.waylo.packagebookingservice.service.CarLicenceRefundService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

/**
 * DECISIONS-3112 2.3: car-rental-service cancelled a paid rental because the licence was not approved in time. The event
 * becomes a row of car_licence_refunds (idempotent) and is acknowledged; the refund itself is tried at once and retried by
 * CarLicenceRefundJob, so an outage never blocks the events behind it. Other tokens of the topic are ignored.
 */
@Component
public class CarLicenceDeadlineListener {

    private static final Logger log = LoggerFactory.getLogger(CarLicenceDeadlineListener.class);

    private final CarLicenceRefundService refunds;

    public CarLicenceDeadlineListener(CarLicenceRefundService refunds) {
        this.refunds = refunds;
    }

    @KafkaListener(topics = "car-rental-events", groupId = "package-booking-service-car-licence",
            containerFactory = "carLicenceEventsListenerContainerFactory")
    public void onCarRentalEvent(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        if (record.value() instanceof CarLicenceDeadlineEvent e) handle(e);
        ack.acknowledge();
    }

    void handle(CarLicenceDeadlineEvent e) {
        if (e.getRentalId() == null) return;
        refunds.enqueue(e.getRentalId(), e.getReason()); // a failure here is not acked: the event comes again
        if (!refunds.process(e.getRentalId())) log.info("Licence refund of rental {} queued for a retry", e.getRentalId());
    }
}
