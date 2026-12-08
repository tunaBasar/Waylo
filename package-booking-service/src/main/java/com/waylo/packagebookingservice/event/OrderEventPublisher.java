package com.waylo.packagebookingservice.event;

import com.waylo.observability.BusinessMetrics;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** Writes events to the transactional outbox (joins the caller's transaction). OutboxRelay sends them to Kafka. */
@Component
public class OrderEventPublisher {

    private static final Logger log = LoggerFactory.getLogger(OrderEventPublisher.class);
    private final OutboxWriter outbox;

    public OrderEventPublisher(OutboxWriter outbox) {
        this.outbox = outbox;
    }

    public void publishOrderCreated(OrderCreatedEvent event) {
        log.info("Queueing OrderCreatedEvent: {}", event.getOrderId());
        outbox.write("ORDER", event.getOrderId().toString(), KafkaTopics.ORDER_EVENTS, event.getOrderId().toString(), event);
        BusinessMetrics.increment("waylo.orders", "event", "created");
    }

    public void publishOrderPaid(OrderPaidEvent event) {
        log.info("Queueing OrderPaidEvent: {}", event.getOrderId());
        outbox.write("ORDER", event.getOrderId().toString(), KafkaTopics.ORDER_EVENTS, event.getOrderId().toString(), event);
        BusinessMetrics.increment("waylo.orders", "event", "paid");
    }

    /** fox 08.12: late DUFFEL ticketing outcome ("Biletiniz kesildi" / "Biletiniz kesilemedi" mails). */
    public void publishFlightTicketing(FlightTicketingEvent event) {
        log.info("Queueing FlightTicketingEvent {}: {}", event.getEventType(), event.getOrderId());
        outbox.write("ORDER", event.getOrderId().toString(), KafkaTopics.ORDER_EVENTS, event.getOrderId().toString(), event);
    }

    public void publishOrderCancelled(OrderCancelledEvent event) {
        log.info("Queueing OrderCancelledEvent: {}", event.getOrderId());
        outbox.write("ORDER", event.getOrderId().toString(), KafkaTopics.ORDER_EVENTS, event.getOrderId().toString(), event);
        BusinessMetrics.increment("waylo.orders", "event", "cancelled");
    }

    public void publishOrderExpired(OrderExpiredEvent event) {
        log.info("Queueing OrderExpiredEvent: {}", event.getOrderId());
        outbox.write("ORDER", event.getOrderId().toString(), KafkaTopics.ORDER_EVENTS, event.getOrderId().toString(), event);
        BusinessMetrics.increment("waylo.orders", "event", "expired");
    }

    /** Split bill events (never logs the payload: SPLIT_CONSENT_CODE carries the one-time code). */
    public void publishSplit(SplitEvent event) {
        log.info("Queueing {} for order {}", event.getEventType(), event.getOrderId());
        outbox.write("ORDER", event.getOrderId().toString(), KafkaTopics.ORDER_EVENTS, event.getOrderId().toString(), event);
    }

    public void publishOrderItemRedeemed(OrderItemRedeemedEvent event) {
        log.info("Queueing OrderItemRedeemedEvent: {}", event.getOrderId());
        outbox.write("ORDER", event.getOrderId().toString(), KafkaTopics.ORDER_EVENTS, event.getOrderId().toString(), event);
    }
}
