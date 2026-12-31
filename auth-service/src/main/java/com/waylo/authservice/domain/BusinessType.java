package com.waylo.authservice.domain;

/**
 * Business category of the organization.
 * Existing (pre-migration) rows default to HOTEL.
 */
public enum BusinessType {
    HOTEL,
    CAR_RENTAL,
    BUS,
    /** Seyahat acentesi (DECISIONS-3112 8.1): sells its own tours. */
    TRAVEL_AGENCY
}
