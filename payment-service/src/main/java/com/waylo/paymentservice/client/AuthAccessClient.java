package com.waylo.paymentservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.util.List;
import java.util.UUID;

/** auth-service internal access check. Requires a signed X-Service-Token (added globally). */
@FeignClient(name = "auth-service", contextId = "authAccessClient", path = "/internal")
public interface AuthAccessClient {

    @GetMapping("/access")
    AccessDecision check(@RequestParam("userId") UUID userId,
                         @RequestParam("organizationId") UUID organizationId,
                         @RequestParam("permission") String permission);

    /** IDs of organizations in ACTIVE status (partner payouts are only requested by active organizations). */
    @GetMapping("/organizations/active-ids")
    List<UUID> activeOrganizationIds();

    /**
     * D148: allHotels/hotelIds are the hotel scope of the allowing grants. Money rows here carry no hotel, so only an
     * organization-wide caller reads earnings and payouts. allHotels null (auth before D148): wide without a HOTEL_* role.
     */
    record AccessDecision(boolean allowed, List<String> roles, Boolean allHotels, List<UUID> hotelIds) {
        public AccessDecision(boolean allowed, List<String> roles) {
            this(allowed, roles, null, null);
        }

        public boolean organizationWide() {
            if (allHotels != null) return allHotels;
            return roles == null || roles.stream().noneMatch(r -> r != null && r.startsWith("HOTEL_"));
        }
    }
}
