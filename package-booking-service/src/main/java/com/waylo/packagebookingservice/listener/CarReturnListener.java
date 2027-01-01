package com.waylo.packagebookingservice.listener;

import com.waylo.packagebookingservice.config.CarReturnKafkaConfig;
import com.waylo.packagebookingservice.event.CarRentalReturnedEvent;
import com.waylo.packagebookingservice.service.RentalReturnReleaseService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * DECISIONS-3112 1.4: the company recorded a return. Stamps the item once and tries the release right away; a payment
 * outage does not block the consumer (the release job retries). Idempotent: a redelivery or a corrected record (version 2+)
 * finds the item stamped or released and does nothing. Other tokens of the topic arrive as null/IGNORED and are acked.
 * A database failure while stamping propagates (no ack) so the container retries.
 */
@Component
public class CarReturnListener {

    private static final Logger log = LoggerFactory.getLogger(CarReturnListener.class);

    private final RentalReturnReleaseService releases;

    public CarReturnListener(RentalReturnReleaseService releases) { this.releases = releases; }

    @KafkaListener(topics = CarReturnKafkaConfig.TOPIC, groupId = CarReturnKafkaConfig.GROUP,
            containerFactory = "carReturnListenerContainerFactory")
    public void onCarRentalEvent(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        if (record.value() instanceof CarRentalReturnedEvent e) handle(e);
        ack.acknowledge();
    }

    void handle(CarRentalReturnedEvent e) {
        if (e.getRentalId() == null) return;
        var due = releases.recordReturn(e.getRentalId(), e.getPickedUpAt());
        log.info("Return of rental {} recorded (version {}), {} item(s) to release", e.getRentalId(), e.getRecordVersion(), due.size());
        for (UUID itemId : due) releases.releaseQuietly(itemId);
    }
}
