package com.waylo.packagebookingservice.client;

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

    /**
     * D148: allHotels/hotelIds are the hotel scope of the allowing grants. allHotels is null from an auth-service before
     * D148: then only a caller without any HOTEL_* role counts as organization wide (fail closed for hotel roles).
     */
    record AccessDecision(boolean allowed, List<String> roles, Boolean allHotels, List<UUID> hotelIds) {
        public AccessDecision(boolean allowed, List<String> roles) {
            this(allowed, roles, null, null);
        }
    }
}
