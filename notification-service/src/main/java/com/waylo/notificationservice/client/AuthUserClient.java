package com.waylo.notificationservice.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.UUID;

/** DECISIONS-3112 9.3: the account language of a recipient (auth-service, X-Service-Token added globally). */
@FeignClient(name = "auth-service", contextId = "authUserClient", path = "/internal/users")
public interface AuthUserClient {

    @GetMapping("/{id}/language")
    UserLanguage language(@PathVariable("id") UUID userId);

    @JsonIgnoreProperties(ignoreUnknown = true)
    record UserLanguage(UUID userId, String language) {}
}
