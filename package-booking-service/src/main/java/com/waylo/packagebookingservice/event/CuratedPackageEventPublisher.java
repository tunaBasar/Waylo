package com.waylo.packagebookingservice.event;

import org.springframework.stereotype.Component;

/** Writes curated package events to the outbox inside the caller's transaction (D118 section 9). */
@Component
public class CuratedPackageEventPublisher {

    private final OutboxWriter outbox;

    public CuratedPackageEventPublisher(OutboxWriter outbox) {
        this.outbox = outbox;
    }

    public void publishReviewed(CuratedPackageReviewedEvent event) {
        String id = event.getPackageId().toString();
        outbox.write("CURATED_PACKAGE", id, KafkaTopics.CURATED_PACKAGE_EVENTS, id, event);
    }
}
