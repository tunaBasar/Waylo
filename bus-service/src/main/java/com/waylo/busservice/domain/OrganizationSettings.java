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
    /** The carrier's address for the e-ticket (BUS-COMPLIANCE-CONTRACT.md 10.2 d), up to 500 characters; null = not entered. */
    @Column(name = "address", length = 500) public String address;
    /** D143: the company's pet rule, shown before buying; null = not stated. */
    @Column(name = "pet_rule", length = 300) public String petRule;
    @Version public Long version;
}
