package com.waylo.notificationservice.service;

import com.waylo.notificationservice.client.AuthUserClient;
import com.waylo.notificationservice.text.MailText;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * DECISIONS-3112 9.3: the language of a customer mail or push. Asked next to the address lookup; no answer, an error
 * or an empty choice means Turkish. A mail is never held back because of the language.
 */
@Component
public class RecipientLanguage {

    private static final Logger log = LoggerFactory.getLogger(RecipientLanguage.class);

    private final AuthUserClient authUserClient;

    public RecipientLanguage(AuthUserClient authUserClient) {
        this.authUserClient = authUserClient;
    }

    public MailText of(UUID userId) {
        if (userId == null || authUserClient == null) return MailText.TR;
        try {
            AuthUserClient.UserLanguage r = authUserClient.language(userId);
            return MailText.of(r == null ? null : r.language());
        } catch (RuntimeException ex) {
            log.warn("Language lookup failed for userId={}: {}, sending in Turkish", userId, ex.getClass().getSimpleName());
            return MailText.TR;
        }
    }

    /** Null-safe for listeners built without a lookup (tests): Turkish. */
    public static MailText of(RecipientLanguage languages, UUID userId) {
        return languages == null ? MailText.TR : languages.of(userId);
    }
}
