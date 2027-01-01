package com.waylo.hotelservice.client;

import java.util.List;
import java.util.UUID;

/**
 * auth's answer. D148: allHotels/hotelIds are the hotels the allowing grants cover inside the organization (owner and staff
 * of the company: all; hotel owner, manager, staff: their hotels). An auth answer before D148 has no allHotels (null).
 */
public record AccessDecision(boolean allowed, List<String> roles, Boolean allHotels, List<UUID> hotelIds) {

    public AccessDecision(boolean allowed, List<String> roles) {
        this(allowed, roles, null, null);
    }

    /**
     * authz 01.01: true when the allowed answer covers {@code hotelId}. Fail closed on an old answer without the scope:
     * only the organization-wide roles (ORGANIZATION_OWNER, ORGANIZATION_STAFF) pass, as HotelScope in package-booking.
     */
    /** Every hotel of the organization (allHotels, or an old answer with a company-wide role). */
    public boolean organizationWide() {
        if (!allowed) return false;
        if (allHotels != null) return allHotels;
        return roles != null && (roles.contains("ORGANIZATION_OWNER") || roles.contains("ORGANIZATION_STAFF"));
    }

    public boolean covers(UUID hotelId) {
        if (!allowed) return false;
        if (hotelId == null) return true;
        if (allHotels != null) return allHotels || (hotelIds != null && hotelIds.contains(hotelId));
        return roles != null && (roles.contains("ORGANIZATION_OWNER") || roles.contains("ORGANIZATION_STAFF"));
    }
}
