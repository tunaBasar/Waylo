package com.waylo.carrentalservice.domain;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

/** DECISIONS-3112 1.3: one version of the return record of a rental. The highest version is current, older ones stay. */
@Entity
@Table(name = "rental_returns")
public class RentalReturn extends Audited {
    @Id public UUID id;
    @Column(name = "rental_id", nullable = false) public UUID rentalId;
    @Column(name = "organization_id", nullable = false) public UUID organizationId;
    @Column(nullable = false) public int version;
    @Column(name = "returned_at", nullable = false) public Instant returnedAt;
    @Column(name = "pickup_odometer") public Integer pickupOdometer;
    @Column(name = "return_odometer") public Integer returnOdometer;
    @JdbcTypeCode(SqlTypes.SMALLINT) @Column(name = "pickup_fuel") public Integer pickupFuel;
    @JdbcTypeCode(SqlTypes.SMALLINT) @Column(name = "return_fuel") public Integer returnFuel;
    @Enumerated(EnumType.STRING) @Column(name = "vehicle_condition", nullable = false) public ReturnCondition condition;
    @Column public String note;
    @Column(name = "charges_json", nullable = false) public String chargesJson = "[]";
    /** Comma separated photo ids of this version. */
    @Column(name = "photo_ids", nullable = false) public String photoIds = "";
    @Column(name = "recorded_by", nullable = false) public UUID recordedBy;
    @Column(name = "by_operations", nullable = false) public boolean byOperations;
    @Column(name = "operations_reason") public String operationsReason;
}
