package com.waylo.carrentalservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;

import java.util.UUID;

@FeignClient(name = "auth-service", path = "/internal")
public interface AuthClient {

    @GetMapping("/access")
    AccessDecision check(@RequestParam("userId") UUID userId,
                         @RequestParam("organizationId") UUID organizationId,
                         @RequestParam("permission") String permission);

    @GetMapping("/organizations/{id}")
    OrgInfo organization(@PathVariable("id") UUID id);

    /** Up to 500 organizations in one call (hog 01.01.2027); unknown ids are left out. */
    @GetMapping("/organizations")
    java.util.List<OrgInfo> organizations(@RequestParam("ids") java.util.List<UUID> ids);
}
