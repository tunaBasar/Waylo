package com.waylo.packagebookingservice.event;

public final class KafkaTopics {
    public static final String BOOKING_EVENTS = "booking-events";
    public static final String ORDER_EVENTS = "order-events";
    /** D118 section 9: CURATED_PACKAGE_REVIEWED. */
    public static final String CURATED_PACKAGE_EVENTS = "curated-package-events";

    private KafkaTopics() {}
}
