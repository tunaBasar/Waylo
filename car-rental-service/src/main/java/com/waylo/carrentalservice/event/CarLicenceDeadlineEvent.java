package com.waylo.carrentalservice.event;

import java.time.Instant;
import java.util.UUID;

/**
 * DECISIONS-3112 2.3: a car rental was cancelled by Waylo because the driving licence was not approved in time (or the
 * approved data failed the rental checks). package-booking-service refunds that one car item in full to every payer.
 * Topic car-rental-events, keyed by the rental id. Carries no licence data.
 */
public class CarLicenceDeadlineEvent extends BaseEvent {

    /** LICENCE_DEADLINE (no approval 24 h before pickup) or LICENCE_CHECK_FAILED (approved data fails the rental rules). */
    private String reason;
    private UUID rentalId;
    private UUID organizationId;
    private UUID customerId;
    private String orderCorrelationId;
    private Instant pickupAt;

    public CarLicenceDeadlineEvent() { super("CAR_LICENCE_DEADLINE", "car-rental-service"); }

    public CarLicenceDeadlineEvent(String reason, UUID rentalId, UUID organizationId, UUID customerId,
                                   String orderCorrelationId, Instant pickupAt) {
        this();
        this.reason = reason;
        this.rentalId = rentalId;
        this.organizationId = organizationId;
        this.customerId = customerId;
        this.orderCorrelationId = orderCorrelationId;
        this.pickupAt = pickupAt;
    }

    /** Writes this event into the outbox of the current transaction. */
    public void writeTo(OutboxWriter outbox) {
        outbox.write("RENTAL", rentalId.toString(), com.waylo.carrentalservice.config.KafkaOutboxConfig.CAR_RENTAL_EVENTS_TOPIC,
                rentalId.toString(), this);
    }

    public String getReason() { return reason; }
    public void setReason(String v) { this.reason = v; }
    public UUID getRentalId() { return rentalId; }
    public void setRentalId(UUID v) { this.rentalId = v; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID v) { this.organizationId = v; }
    public UUID getCustomerId() { return customerId; }
    public void setCustomerId(UUID v) { this.customerId = v; }
    public String getOrderCorrelationId() { return orderCorrelationId; }
    public void setOrderCorrelationId(String v) { this.orderCorrelationId = v; }
    public Instant getPickupAt() { return pickupAt; }
    public void setPickupAt(Instant v) { this.pickupAt = v; }
}
