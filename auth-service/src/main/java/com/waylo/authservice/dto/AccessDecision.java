package com.waylo.authservice.dto;

import java.util.List;
import java.util.UUID;

/**
 * Read-only access-decision response returned by the internal access-check endpoint.
 * D148 hotel scope of the allowing grants: allHotels true when one of them covers the whole organization (owner,
 * organization staff); else hotelIds are the hotels of the HOTEL scoped grants (HOTEL_OWNER, HOTEL_MANAGER, HOTEL_STAFF).
 * Callers treat a missing allHotels (old auth) as false, so a hotel role without hotelIds sees no hotel rows.
 */
public record AccessDecision(boolean allowed, List<String> roles, boolean allHotels, List<UUID> hotelIds) {
    public AccessDecision(boolean allowed, List<String> roles) {
        this(allowed, roles, false, List.of());
    }
}
