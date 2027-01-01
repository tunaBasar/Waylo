package com.waylo.authservice.service;

import com.waylo.authservice.domain.*;
import com.waylo.authservice.dto.AccessDecision;
import com.waylo.authservice.repository.AccessQueryRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Fail-closed access evaluation service.
 *
 * Called by domain services (e.g. hotel-service) to ask whether a user may perform
 * a permission on an organization or hotel.
 */
@Service
@Transactional(readOnly = true)
public class AccessService {

    private static final Logger log = LoggerFactory.getLogger(AccessService.class);
    private static final List<String> EMPTY_ROLES = List.of();

    private final AccessQueryRepository accessQueryRepository;

    /**
     * ORG-SUSPEND: what the staff of a SUSPENDED organization may still do: serve the people who already paid. See the
     * bookings (READ) and redeem / check in / board them (REDEEM). New sales stay closed where they are made: an own sale
     * of the hotel checks the company in hotel-service (OwnSaleController), offers and payments everywhere else. The money
     * of such a redeem is released to the company's balance but waits, because payouts need an ACTIVE company.
     */
    static final java.util.Set<Permission> SUSPENDED_PERMISSIONS = java.util.EnumSet.of(Permission.RESERVATION_READ, Permission.RESERVATION_REDEEM);

    public AccessService(AccessQueryRepository accessQueryRepository) {
        this.accessQueryRepository = accessQueryRepository;
    }

    /**
     * Check whether {@code userId} may perform {@code permission} on
     * {@code organizationId} (and optionally {@code hotelId}).
     *
     * @param userId        user to check (nullable -> denied)
     * @param organizationId organization to check (nullable -> denied)
     * @param hotelId        hotel scope (nullable -> ORGANIZATION_OWNER only for HOTEL_MANAGE/ROOM_MANAGE)
     * @param permission     permission to evaluate (nullable -> denied)
     * @return access decision (always non-null, fail-closed)
     */
    public AccessDecision check(
            UUID userId,
            UUID organizationId,
            UUID hotelId,
            Permission permission) {

        // Null-guard: deny on missing inputs
        if (userId == null || organizationId == null || permission == null) {
            return new AccessDecision(false, EMPTY_ROLES);
        }

        try {
            List<RoleAssignment> grants = accessQueryRepository.findActiveGrants(userId, organizationId);
            if (grants.isEmpty() && SUSPENDED_PERMISSIONS.contains(permission)) {
                // ORG-SUSPEND: a suspended company still serves its paid bookings
                grants = accessQueryRepository.findSuspendedGrants(userId, organizationId);
            }

            if (grants.isEmpty()) {
                return new AccessDecision(false, EMPTY_ROLES);
            }

            boolean allow = evaluate(grants, hotelId, permission);
            List<String> roleNames = roleNames(grants);
            if (!allow) return new AccessDecision(false, roleNames);
            // D148: which hotels the allowing grants cover (the caller filters its rows by them)
            boolean allHotels = false;
            java.util.LinkedHashSet<UUID> hotels = new java.util.LinkedHashSet<>();
            for (RoleAssignment g : grants) {
                if (!isAllowed(g, hotelId, permission)) continue;
                if (g.getScopeType() == ScopeType.HOTEL && g.getScopeId() != null) hotels.add(g.getScopeId());
                else allHotels = true;
            }
            return new AccessDecision(true, roleNames, allHotels, allHotels ? List.of() : List.copyOf(hotels));

        } catch (Exception e) {
            // Fail closed: log.warn without stack trace or user data
            log.warn("Access evaluation error for user {} on organization {}: {}",
                    userId, organizationId, e.getMessage());
            return new AccessDecision(false, EMPTY_ROLES);
        }
    }

    /**
     * Core evaluation logic (extracted for testability and clarity).
     */
    static boolean evaluate(List<RoleAssignment> grants, UUID hotelId, Permission permission) {
        for (RoleAssignment grant : grants) {
            if (isAllowed(grant, hotelId, permission)) {
                return true;
            }
        }
        return false;
    }

    /** Check a single grant against the requested permission. */
    private static boolean isAllowed(RoleAssignment grant, UUID hotelId, Permission permission) {
        Role role = grant.getRole();
        ScopeType scopeType = grant.getScopeType();
        UUID scopeId = grant.getScopeId();

        if (permission == Permission.HOTEL_READ) {
            return true; // any active grant on the organization
        }

        if (permission == Permission.RESERVATION_READ || permission == Permission.RESERVATION_REDEEM) {
            return role == Role.ORGANIZATION_OWNER || role == Role.HOTEL_OWNER
                    || role == Role.HOTEL_MANAGER || role == Role.HOTEL_STAFF || role == Role.ORGANIZATION_STAFF;
        }

        if (permission == Permission.FINANCE_READ || permission == Permission.PACKAGE_MANAGE) {
            return role == Role.ORGANIZATION_OWNER || role == Role.HOTEL_OWNER || role == Role.HOTEL_MANAGER;
        }

        // HOTEL_CREATE: denied on CAR_RENTAL and BUS orgs; otherwise allowed for ORGANIZATION_OWNER with org scope.
        if (permission == Permission.HOTEL_CREATE) {
            if (scopeType == ScopeType.ORGANIZATION) {
                BusinessType businessType = getOrganizationBusinessType(grant);
                if (businessType == BusinessType.CAR_RENTAL || businessType == BusinessType.BUS
                        || businessType == BusinessType.TRAVEL_AGENCY) {
                    return false;
                }
                return true;
            }
            return false;
        }

        // FLEET_MANAGE: allowed only for ORGANIZATION_OWNER of a CAR_RENTAL org.
        if (permission == Permission.FLEET_MANAGE) {
            if (role != Role.ORGANIZATION_OWNER || scopeType != ScopeType.ORGANIZATION) {
                return false;
            }
            return getOrganizationBusinessType(grant) == BusinessType.CAR_RENTAL;
        }

        // BUS_MANAGE: allowed only for ORGANIZATION_OWNER of a BUS org.
        if (permission == Permission.BUS_MANAGE) {
            if (role != Role.ORGANIZATION_OWNER || scopeType != ScopeType.ORGANIZATION) {
                return false;
            }
            return getOrganizationBusinessType(grant) == BusinessType.BUS;
        }

        // D128 desks: owner or ORGANIZATION_STAFF of that kind of organisation; staff has nothing else beyond reservations.
        if (permission == Permission.RENTAL_DESK || permission == Permission.BUS_DESK || permission == Permission.TOUR_DESK) {
            boolean member = (role == Role.ORGANIZATION_OWNER || role == Role.ORGANIZATION_STAFF) && scopeType == ScopeType.ORGANIZATION;
            if (!member) return false;
            BusinessType want = permission == Permission.RENTAL_DESK ? BusinessType.CAR_RENTAL
                    : permission == Permission.BUS_DESK ? BusinessType.BUS : BusinessType.TRAVEL_AGENCY;
            return getOrganizationBusinessType(grant) == want;
        }

        // TOUR_MANAGE: allowed only for ORGANIZATION_OWNER of a TRAVEL_AGENCY org (DECISIONS-3112 8.1).
        if (permission == Permission.TOUR_MANAGE) {
            if (role != Role.ORGANIZATION_OWNER || scopeType != ScopeType.ORGANIZATION) {
                return false;
            }
            return getOrganizationBusinessType(grant) == BusinessType.TRAVEL_AGENCY;
        }

        switch (role) {
            case ORGANIZATION_OWNER:
                // ORGANIZATION_OWNER with scope ORGANIZATION -> allows HOTEL_MANAGE/ROOM_MANAGE
                // for HOTEL orgs (other permissions handled above).
                if (scopeType == ScopeType.ORGANIZATION) {
                    return true;
                }
                return false;

            case HOTEL_OWNER:
            case HOTEL_MANAGER:
                // Requires scope HOTEL and matching scopeId == hotelId
                if (scopeType == ScopeType.HOTEL && scopeId != null && scopeId.equals(hotelId)) {
                    // HOTEL_MANAGE and ROOM_MANAGE are allowed for own hotel
                    return (permission == Permission.HOTEL_MANAGE || permission == Permission.ROOM_MANAGE);
                }
                return false;

            case HOTEL_STAFF:
                // No permissions in this version
                return false;

            default:
                return false;
        }
    }

    /** Read businessType from the organization behind the grant's membership. */
    private static BusinessType getOrganizationBusinessType(RoleAssignment grant) {
        try {
            com.waylo.authservice.domain.OrganizationMembership membership = grant.getMembership();
            if (membership != null) {
                com.waylo.authservice.domain.Organization org = membership.getOrganization();
                if (org != null) {
                    return org.getBusinessType();
                }
            }
        } catch (Exception e) {
            // If any accessor throws, fall back to HOTEL (fail-safe).
        }
        return BusinessType.HOTEL;
    }

    /** Collect role names from the grant set. */
    private static List<String> roleNames(List<RoleAssignment> grants) {
        List<String> names = new ArrayList<>(grants.size());
        for (RoleAssignment grant : grants) {
            names.add(grant.getRole().name());
        }
        return names;
    }
}
