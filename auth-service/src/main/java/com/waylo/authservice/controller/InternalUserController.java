package com.waylo.authservice.controller;

import com.waylo.authservice.service.AccountService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * DECISIONS-3112 9.3: the language of a mail or push recipient for notification-service.
 * Protected by service-auth-common ServiceAuthFilter (X-Service-Token, caller allowlist in application.yml).
 */
@RestController
@RequestMapping("/internal/users")
public class InternalUserController {

    public record UserLanguageResponse(UUID userId, String language) {}

    private final AccountService accountService;

    public InternalUserController(AccountService accountService) {
        this.accountService = accountService;
    }

    /** language is "tr", "en" or null (never chosen or unknown user: the caller sends Turkish). */
    @GetMapping("/{id}/language")
    public UserLanguageResponse language(@PathVariable UUID id) {
        return new UserLanguageResponse(id, accountService.languageOf(id));
    }
}
