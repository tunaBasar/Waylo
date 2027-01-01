package com.waylo.packagebookingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.UUID;

/**
 * auth-service GET /internal/organizations/{id} (plain body, no ApiResponse wrapper). Requires a signed X-Service-Token
 * (added globally), same as {@link AuthAccessClient}. D118: the creator name of partner packages.
 */
@FeignClient(name = "auth-service", contextId = "authOrganizationClient", path = "/internal/organizations")
public interface AuthOrganizationClient {

    @GetMapping("/{id}")
    OrganizationDetail getOrganization(@PathVariable("id") UUID id);

    /** ORG-SUSPEND: ids of the organizations in ACTIVE status (the one source of "may sell"). */
    @GetMapping("/active-ids")
    java.util.List<UUID> activeIds();

    record OrganizationDetail(UUID id, String name, String status, String businessType) {}
}
