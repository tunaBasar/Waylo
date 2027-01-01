package com.waylo.authservice.domain;

/** Business roles. Global USER/ADMIN remains in UserRole. */
public enum Role {
    ORGANIZATION_OWNER,
    HOTEL_OWNER,
    HOTEL_MANAGER,
    HOTEL_STAFF,
    /** BUSINESS-STAFF-CONTRACT (D128): staff of a car rental, bus or travel agency organisation, scope ORGANIZATION only. */
    ORGANIZATION_STAFF
}
