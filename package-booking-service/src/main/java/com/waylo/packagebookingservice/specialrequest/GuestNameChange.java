package com.waylo.packagebookingservice.specialrequest;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** SPECIAL-REQUESTS-CONTRACT.md 4.1: one change of a hotel item's guest names after payment (names only, personal data). */
@Entity
@Table(name = "order_item_guest_name_changes")
public class GuestNameChange {
    @Id public UUID id;
    @Column(name = "order_item_id", nullable = false, updatable = false) public UUID orderItemId;
    @Column(name = "supplier_organization_id", updatable = false) public UUID supplierOrganizationId;
    @Column(name = "changed_by", nullable = false, updatable = false) public UUID changedBy;
    @Column(name = "changed_at", nullable = false, updatable = false) public Instant changedAt;
    @Column(name = "old_names", updatable = false) public String oldNames;
    @Column(name = "new_names", updatable = false) public String newNames;

    @Override
    public String toString() { return "GuestNameChange[" + orderItemId + "]"; }
}
