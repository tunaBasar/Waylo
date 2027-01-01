package com.waylo.authservice.controller;

import com.waylo.authservice.repository.UserRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/**
 * D144 2: accounts closed in the last days, for the daily catch-up of crm, notification and car-rental (a USER_DELETED
 * missed while a service was down longer than the topic keeps it). Ids only. Service token, allowlist in application.yml.
 */
@RestController
@RequestMapping("/internal/closed-accounts")
public class InternalClosedAccountsController {

    private final UserRepository users;

    public InternalClosedAccountsController(UserRepository users) {
        this.users = users;
    }

    /** At most 5000 ids of accounts closed on or after `since` (Istanbul day, never more than 60 days back). */
    @GetMapping
    public List<UUID> closed(@RequestParam @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate since) {
        LocalDateTime from = since.atStartOfDay();
        LocalDateTime floor = LocalDateTime.now().minusDays(60);
        return users.findClosedSince(from.isBefore(floor) ? floor : from, PageRequest.of(0, 5000));
    }
}
