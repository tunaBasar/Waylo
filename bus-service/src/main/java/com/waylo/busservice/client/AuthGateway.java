package com.waylo.busservice.client;

import com.waylo.busservice.exception.ApiException;
import com.waylo.busservice.exception.ForbiddenException;
import com.waylo.busservice.exception.ResourceNotFoundException;
import feign.FeignException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import com.waylo.busservice.tenant.TenantContext;
import java.util.Optional;
import java.util.UUID;

/** Fail-closed wrapper around auth-service. */
@Component
public class AuthGateway {

    private static final Logger log = LoggerFactory.getLogger(AuthGateway.class);

    private final AuthClient client;

    public AuthGateway(AuthClient client) { this.client = client; }

    /** Partner guard: BUS_MANAGE on a BUS organization. 403 when denied, 503 when auth is unreachable. */
    public OrgInfo requireBusManager(UUID userId, UUID organizationId) {
        AccessDecision decision;
        try {
            decision = client.check(userId, organizationId, "BUS_MANAGE");
        } catch (RuntimeException ex) {
            throw unavailable(ex);
        }
        if (decision == null || !decision.allowed()) {
            throw new ForbiddenException("You are not allowed to manage this organization");
        }
        OrgInfo org = organization(organizationId);
        if (!org.bus()) {
            throw new ForbiddenException("Organization is not a bus company partner");
        }
        // RM-14: from here on this request's transactions run in RLS partner mode scoped to this organization.
        TenantContext.authorizePartner(organizationId);
        return org;
    }

    /**
     * BUS-BOARDING-CONTRACT 4: the boarding list and its ticks, for BUS_MANAGE (owner) or RESERVATION_REDEEM (the roles that
     * scan, also the conductor's restricted account) on a BUS organization. Partner RLS mode like requireBusManager.
     */
    public OrgInfo requireBoarding(UUID userId, UUID organizationId) {
        boolean allowed;
        try {
            AccessDecision manage = client.check(userId, organizationId, "BUS_MANAGE");
            allowed = manage != null && manage.allowed();
            if (!allowed) {
                AccessDecision redeem = client.check(userId, organizationId, "RESERVATION_REDEEM");
                allowed = redeem != null && redeem.allowed();
            }
        } catch (RuntimeException ex) {
            throw unavailable(ex);
        }
        if (!allowed) throw new ForbiddenException("You are not allowed to see the boarding of this organization");
        OrgInfo org = organization(organizationId);
        if (!org.bus()) throw new ForbiddenException("Organization is not a bus company partner");
        TenantContext.authorizePartner(organizationId);
        return org;
    }

    /** BUSINESS-STAFF-CONTRACT (D128): owner or ORGANIZATION_STAFF (BUS_DESK), for the passenger list. */
    public OrgInfo requireBusDesk(UUID userId, UUID organizationId) {
        AccessDecision decision;
        try {
            decision = client.check(userId, organizationId, "BUS_DESK");
        } catch (RuntimeException ex) {
            throw unavailable(ex);
        }
        if (decision == null || !decision.allowed()) {
            throw new ForbiddenException("You are not allowed to see this organization's passengers");
        }
        OrgInfo org = organization(organizationId);
        if (!org.bus()) {
            throw new ForbiddenException("Organization is not a bus company partner");
        }
        TenantContext.authorizePartner(organizationId);
        return org;
    }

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

    /**
     * z1 01.01.2027: true only for BUS_MANAGE (the owner). Staff, a denial and an unreachable auth-service all give false,
     * so the caller falls back to the narrower staff view (fail closed).
     */
    public boolean isBusManager(UUID userId, UUID organizationId) {
        try {
            AccessDecision d = client.check(userId, organizationId, "BUS_MANAGE");
            return d != null && d.allowed();
        } catch (RuntimeException ex) {
            log.warn("BUS_MANAGE check failed for userId={}, staff view served", userId);
            return false;
        }
    }

    /** 404 when missing, 503 when auth is unreachable. */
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
