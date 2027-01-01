package com.waylo.carrentalservice.domain;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "rentals")
public class Rental extends Audited {
    @Id public UUID id;
    @Column(name = "organization_id", nullable = false) public UUID organizationId;
    @Column(name = "customer_id", nullable = false) public UUID customerId;
    @Column(name = "vehicle_id", nullable = false) public UUID vehicleId;
    @Column(name = "pickup_branch_id", nullable = false) public UUID pickupBranchId;
    @Column(name = "return_branch_id", nullable = false) public UUID returnBranchId;
    @Enumerated(EnumType.STRING) @Column(nullable = false) public CarCategory category;
    @Enumerated(EnumType.STRING) @Column(nullable = false) public Transmission transmission;
    @Column(name = "pickup_at", nullable = false) public Instant pickupAt;
    @Column(name = "return_at", nullable = false) public Instant returnAt;
    @Column(name = "chargeable_days", nullable = false) public int chargeableDays;
    @Column(name = "daily_rate", nullable = false) public BigDecimal dailyRate;
    @Column(name = "one_way_fee", nullable = false) public BigDecimal oneWayFee;
    @Column(name = "total_amount", nullable = false) public BigDecimal totalAmount;
    @Column(nullable = false) public String currency;
    @Column(name = "deposit_amount", nullable = false) public BigDecimal depositAmount;
    @Column(name = "km_limit_per_day") public Integer kmLimitPerDay;
    @Column(name = "driver_age", nullable = false) public int driverAge;
    @Enumerated(EnumType.STRING) @Column(nullable = false) public RentalStatus status;
    @Column(name = "hold_expires_at", nullable = false) public Instant holdExpiresAt;
    @Column(name = "idempotency_key", nullable = false) public String idempotencyKey;
    @Column(name = "order_correlation_id") public String orderCorrelationId;
    @Column(name = "licence_class") public String licenceClass;
    @Column(name = "licence_expiry_date") public java.time.LocalDate licenceExpiryDate;
    @Column(name = "licence_verified_at") public Instant licenceVerifiedAt;
    @Column(name = "licence_full_name") public String licenceFullName;
    /** DECISIONS-3112 2.2 (V14): ordered while the licence was PENDING; the approval fills the snapshot above. */
    @Column(name = "licence_pending", nullable = false) public boolean licencePending;
    @Column(name = "licence_deadline_at") public Instant licenceDeadlineAt;
    @Column(name = "min_license_years") public Integer minLicenseYears;
    @Column(name = "min_driver_age") public Integer minDriverAge;
    /** LICENCE_DEADLINE or LICENCE_CHECK_FAILED when Waylo cancelled the rental (V14), else null. */
    @Column(name = "cancel_reason") public String cancelReason;
    @Column(name = "picked_up_at") public Instant pickedUpAt;
    @Column(name = "pickup_odometer") public Integer pickupOdometer;
    @JdbcTypeCode(SqlTypes.SMALLINT) @Column(name = "pickup_fuel") public Integer pickupFuel;
    @Column(name = "return_reminders_sent", nullable = false) public int returnRemindersSent;
    @Column(name = "return_reminder_at") public Instant returnReminderAt;
    /** D125 (V15): [{days, dailyRate, season}] in rental order; null for rentals before V15. */
    @JdbcTypeCode(SqlTypes.JSON) @Column(name = "price_lines", columnDefinition = "jsonb")
    public java.util.List<java.util.Map<String, Object>> priceLines;
    @Version public Long version;
}
