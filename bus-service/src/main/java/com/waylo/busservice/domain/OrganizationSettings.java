package com.waylo.busservice.domain;

import jakarta.persistence.*;

import java.util.UUID;

/** Per-company bus sales rules (BUS-COMPLIANCE-CONTRACT.md section 4). Missing row = defaults. */
@Entity
@Table(name = "organization_settings")
public class OrganizationSettings extends Audited {
    @Id @Column(name = "organization_id") public UUID organizationId;
    /** false (default) = the neighbour seat of a 2-seat block may not be sold to the other gender. */
    @Column(name = "allow_mixed_gender_neighbours", nullable = false) public boolean allowMixedGenderNeighbours;
    @Version public Long version;
}
