package com.waylo.carrentalservice.event;

import java.time.Instant;
import java.util.UUID;

/**
 * DECISIONS-3112 1.4: the company (or operations for it) recorded the return of a rental, one event per version of the
 * record. package-booking-service releases the car item's escrow once (on the first event it sees for the rental, a
 * correction never releases again) and the customer is told. Topic car-rental-events, keyed by the rental id.
 * Carries no photos and no amounts that could change the released money.
 */
public class RentalReturnedEvent extends BaseEvent {

    private UUID rentalId;
    private UUID organizationId;
    private UUID customerId;
    private String orderCorrelationId;
    private int recordVersion;
    private Instant returnedAt;
    /** NO_DAMAGE or DAMAGE. */
    private String condition;
    private boolean byOperations;
    /** Null for a rental picked up before the scan kept the money held (its escrow was released at the scan). */
    private Instant pickedUpAt;

    public RentalReturnedEvent() { super("CAR_RENTAL_RETURNED", "car-rental-service"); }

    public RentalReturnedEvent(UUID rentalId, UUID organizationId, UUID customerId, String orderCorrelationId,
                               int recordVersion, Instant returnedAt, String condition, boolean byOperations,
                               Instant pickedUpAt) {
        this();
        this.rentalId = rentalId;
        this.organizationId = organizationId;
        this.customerId = customerId;
        this.orderCorrelationId = orderCorrelationId;
        this.recordVersion = recordVersion;
        this.returnedAt = returnedAt;
        this.condition = condition;
        this.byOperations = byOperations;
        this.pickedUpAt = pickedUpAt;
    }

    /** Writes this event into the outbox of the current transaction. */
    public void writeTo(OutboxWriter outbox) {
        outbox.write("RENTAL", rentalId.toString(), com.waylo.carrentalservice.config.KafkaOutboxConfig.CAR_RENTAL_EVENTS_TOPIC,
                rentalId.toString(), this);
    }

    public UUID getRentalId() { return rentalId; }
    public void setRentalId(UUID v) { this.rentalId = v; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID v) { this.organizationId = v; }
    public UUID getCustomerId() { return customerId; }
    public void setCustomerId(UUID v) { this.customerId = v; }
    public String getOrderCorrelationId() { return orderCorrelationId; }
    public void setOrderCorrelationId(String v) { this.orderCorrelationId = v; }
    public int getRecordVersion() { return recordVersion; }
    public void setRecordVersion(int v) { this.recordVersion = v; }
    public Instant getReturnedAt() { return returnedAt; }
    public void setReturnedAt(Instant v) { this.returnedAt = v; }
    public String getCondition() { return condition; }
    public void setCondition(String v) { this.condition = v; }
    public boolean isByOperations() { return byOperations; }
    public void setByOperations(boolean v) { this.byOperations = v; }
    public Instant getPickedUpAt() { return pickedUpAt; }
    public void setPickedUpAt(Instant v) { this.pickedUpAt = v; }
}
