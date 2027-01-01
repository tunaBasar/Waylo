package com.waylo.notificationservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.util.List;
import java.util.UUID;

/** D144 2: accounts closed in the last days (auth-service, service token), for the daily catch-up of missed USER_DELETED. */
@FeignClient(name = "auth-service", contextId = "closedAccountsClient", path = "/internal/closed-accounts")
public interface ClosedAccountsClient {
    @GetMapping
    List<UUID> closed(@RequestParam("since") java.time.LocalDate since);
}
