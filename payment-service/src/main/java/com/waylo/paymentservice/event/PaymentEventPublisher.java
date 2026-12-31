package com.waylo.paymentservice.event;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** Writes events to the transactional outbox (joins the caller's transaction). OutboxRelay sends them to Kafka. */
@Component
public class PaymentEventPublisher {

    private static final Logger log = LoggerFactory.getLogger(PaymentEventPublisher.class);
    private final OutboxWriter outbox;

    public PaymentEventPublisher(OutboxWriter outbox) {
        this.outbox = outbox;
    }

    public void publishPaymentCompleted(PaymentCompletedEvent event) {
        log.info("Queueing PaymentCompletedEvent: {}", event.getPaymentId());
        outbox.write("PAYMENT", event.getPaymentId().toString(), KafkaTopics.PAYMENT_EVENTS, event.getPaymentId().toString(), event);
    }

    public void publishPaymentRefunded(PaymentRefundedEvent event) {
        log.info("Queueing PaymentRefundedEvent: {}", event.getPaymentId());
        outbox.write("PAYMENT", event.getPaymentId().toString(), KafkaTopics.PAYMENT_EVENTS, event.getPaymentId().toString(), event);
    }

    public void publishPayoutPaid(PayoutPaidEvent event) {
        log.info("Queueing PayoutPaidEvent: {}", event.getPayoutId());
        outbox.write("PAYOUT", event.getPayoutId().toString(), KafkaTopics.PAYMENT_EVENTS, event.getOrganizationId().toString(), event);
    }

    public void publishPayoutRequested(PayoutRequestedEvent event) {
        log.info("Queueing PayoutRequestedEvent: {}", event.getPayoutId());
        outbox.write("PAYOUT", event.getPayoutId().toString(), KafkaTopics.PAYMENT_EVENTS, event.getOrganizationId().toString(), event);
    }

    public void publishPayoutFailed(PayoutFailedEvent event) {
        log.info("Queueing PayoutFailedEvent: {}", event.getPayoutId());
        outbox.write("PAYOUT", event.getPayoutId().toString(), KafkaTopics.PAYMENT_EVENTS, event.getOrganizationId().toString(), event);
    }

    /** PERSONA-FIXES 6.1: payout profile or bank account decision (PAYOUT_PROFILE | BANK_ACCOUNT) for the owners' e-mail. */
    public void publishPartnerDecision(java.util.UUID organizationId, String subjectType, String decision, String reason) {
        log.info("Queueing PartnerDecisionEvent {} {} for organization {}", subjectType, decision, organizationId);
        PartnerDecisionEvent e = new PartnerDecisionEvent(organizationId, subjectType, null, decision, reason, "/partner/earnings");
        outbox.write(subjectType, organizationId.toString(), PartnerDecisionEvent.TOPIC, organizationId.toString(), e);
    }
}
