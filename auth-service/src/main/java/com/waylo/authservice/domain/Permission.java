package com.waylo.authservice.domain;

/** Internal permissions evaluated by the access-check endpoint. */
public enum Permission {
    HOTEL_CREATE,
    HOTEL_MANAGE,
    ROOM_MANAGE,
    /** Read non-public hotels of the organization: any active member. */
    HOTEL_READ,
    /** See reservations/order items of the organization: ORGANIZATION_OWNER, HOTEL_OWNER, HOTEL_MANAGER, HOTEL_STAFF. */
    RESERVATION_READ,
    /** Redeem a customer voucher (releases escrow): same roles as RESERVATION_READ. */
    RESERVATION_REDEEM,
    /** Read payouts, balance, earnings and bank account: ORGANIZATION_OWNER, HOTEL_OWNER, HOTEL_MANAGER (not HOTEL_STAFF). */
    FINANCE_READ,
    /** Manage vehicles for CAR_RENTAL orgs: ORGANIZATION_OWNER of a CAR_RENTAL org only. */
    FLEET_MANAGE,
    /** Manage buses, trips and documents for BUS orgs: ORGANIZATION_OWNER of a BUS org only. */
    BUS_MANAGE,
    /** Manage curated packages (D118): ORGANIZATION_OWNER of any business type, HOTEL_OWNER, HOTEL_MANAGER (not HOTEL_STAFF). */
    PACKAGE_MANAGE,
    /** Manage tours, departures and agency documents (DECISIONS-3112 8): ORGANIZATION_OWNER of a TRAVEL_AGENCY org only. */
    TOUR_MANAGE
}
