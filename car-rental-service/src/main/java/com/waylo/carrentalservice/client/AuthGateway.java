package com.waylo.carrentalservice.client;

import com.waylo.carrentalservice.exception.ApiException;
import com.waylo.carrentalservice.exception.ForbiddenException;
import com.waylo.carrentalservice.exception.ResourceNotFoundException;
import feign.FeignException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import com.waylo.carrentalservice.tenant.TenantContext;
import java.util.Optional;
import java.util.UUID;

/** Fail-closed wrapper around auth-service. */
@Component
public class AuthGateway {

    private static final Logger log = LoggerFactory.getLogger(AuthGateway.class);

    private final AuthClient client;

    public AuthGateway(AuthClient client) { this.client = client; }

    /** Partner guard: FLEET_MANAGE on a CAR_RENTAL organization. 403 when denied, 503 when auth is unreachable. */
    public OrgInfo requireFleetManager(UUID userId, UUID organizationId) {
        AccessDecision decision;
        try {
            decision = client.check(userId, organizationId, "FLEET_MANAGE");
        } catch (RuntimeException ex) {
            throw unavailable(ex);
        }
        if (decision == null || !decision.allowed()) {
            throw new ForbiddenException("You are not allowed to manage this organization's fleet");
        }
        OrgInfo org = organization(organizationId);
        if (!org.carRental()) {
            throw new ForbiddenException("Organization is not a car rental partner");
        }
        // RM-14: from here on this request's transactions run in RLS partner mode scoped to this organization.
        TenantContext.authorizePartner(organizationId);
        return org;
    }

    /**
     * Rental desk (feedback 2027-01-01, item 31): the owner and the counter staff of a CAR_RENTAL organization (RENTAL_DESK
     * in auth-service). Rentals, branches and cars to read, pick-up values, return with photos; never prices, fleet,
     * documents or money.
     */
    public OrgInfo requireRentalDesk(UUID userId, UUID organizationId) {
        AccessDecision decision;
        try {
            decision = client.check(userId, organizationId, "RENTAL_DESK");
        } catch (RuntimeException ex) {
            throw unavailable(ex);
        }
        if (decision == null || !decision.allowed()) {
            throw new ForbiddenException("You are not allowed to work on this organization's rentals");
        }
        OrgInfo org = organization(organizationId);
        if (!org.carRental()) {
            throw new ForbiddenException("Organization is not a car rental partner");
        }
        TenantContext.authorizePartner(organizationId);
        return org;
    }

    /** 404 when missing, 503 when auth is unreachable. */
    /** Organizations by id in one call per 500 (admin lists); auth unreachable: an empty map, the names stay empty. */
    /** w1: like organizations, plus which ids auth answered without (deleted), apart from "auth did not answer". */
    public OrgLookup<OrgInfo> lookup(java.util.Collection<UUID> ids) {
        return OrgLookup.of(ids, part -> {
            try {
                return client.organizations(part);
            } catch (RuntimeException ex) {
                log.warn("Organization batch lookup failed: {}", ex.getMessage());
                throw ex;
            }
        }, OrgInfo::id);
    }

    public java.util.Map<UUID, OrgInfo> organizations(java.util.Collection<UUID> ids) {
        java.util.Map<UUID, OrgInfo> out = new java.util.HashMap<>();
        java.util.List<UUID> all = new java.util.ArrayList<>(new java.util.LinkedHashSet<>(ids));
        for (int i = 0; i < all.size(); i += 500) {
            try {
                java.util.List<OrgInfo> part = client.organizations(all.subList(i, Math.min(i + 500, all.size())));
                if (part != null) for (OrgInfo o : part) if (o != null && o.id() != null) out.put(o.id(), o);
            } catch (RuntimeException ex) {
                log.warn("Organization batch lookup failed: {}", ex.getMessage());
                return out;
            }
        }
        return out;
    }

    public OrgInfo organization(UUID organizationId) {
        try {
            OrgInfo org = client.organization(organizationId);
            if (org == null) {
                throw new ResourceNotFoundException("Organization not found: " + organizationId);
            }
            return org;
        } catch (FeignException.NotFound ex) {
            throw new ResourceNotFoundException("Organization not found: " + organizationId);
        } catch (ResourceNotFoundException ex) {
            throw ex;
        } catch (RuntimeException ex) {
            throw unavailable(ex);
        }
    }

    /** For query-time sellability: any failure means "not sellable". */
    public Optional<OrgInfo> lookupOrEmpty(UUID organizationId) {
        try {
            return Optional.ofNullable(client.organization(organizationId));
        } catch (RuntimeException ex) {
            log.warn("Organization lookup failed for {}: {}", organizationId, ex.getMessage());
            return Optional.empty();
        }
    }

    private ApiException unavailable(RuntimeException ex) {
        log.warn("auth-service unavailable: {}", ex.getMessage());
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AUTH_UNAVAILABLE",
                "Authorization service is unavailable, try again later");
    }
}
