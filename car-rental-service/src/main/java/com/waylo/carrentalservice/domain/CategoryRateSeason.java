package com.waylo.carrentalservice.domain;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** D125: a season daily price of one rate, both days included (V15). */
@Entity
@Table(name = "category_rate_seasons")
public class CategoryRateSeason extends Audited {
    @Id public UUID id;
    @Column(name = "rate_id", nullable = false) public UUID rateId;
    @Column(name = "organization_id", nullable = false) public UUID organizationId;
    @Column public String name;
    @Column(name = "valid_from", nullable = false) public LocalDate validFrom;
    @Column(name = "valid_to", nullable = false) public LocalDate validTo;
    @Column(name = "daily_rate", nullable = false) public BigDecimal dailyRate;
    @Version public Long version;
}
