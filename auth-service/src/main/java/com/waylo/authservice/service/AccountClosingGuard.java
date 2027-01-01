package com.waylo.authservice.service;

import com.waylo.authservice.client.UserBusinessClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

import static org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE;

/**
 * D144 1: an account is closed only when package-booking says nothing of the user is still open (paid service ahead,
 * a paid share of an open split). Fail closed: without an answer nothing is deleted.
 */
@Service
public class AccountClosingGuard {

    private static final Logger log = LoggerFactory.getLogger(AccountClosingGuard.class);
    public static final String CHECK_FAILED = "Açık siparişleriniz şu an kontrol edilemiyor, hesabınız kapatılmadı. Lütfen biraz sonra tekrar deneyin.";

    private final UserBusinessClient client;

    public AccountClosingGuard(UserBusinessClient client) {
        this.client = client;
    }

    /** The open business; 503 when package-booking does not answer (the closing then stops). */
    public UserBusinessClient.Business check(UUID userId) {
        try {
            UserBusinessClient.Envelope e = client.get(userId);
            if (e == null || e.data() == null) throw new IllegalStateException("empty answer");
            return e.data();
        } catch (RuntimeException e) {
            log.warn("Open business of a user could not be read, account not closed: {}", e.getMessage());
            throw new ResponseStatusException(SERVICE_UNAVAILABLE, CHECK_FAILED);
        }
    }

    /** After the closing: unpaid orders cancelled, unpaid invitations declined (best effort: unpaid orders also expire on their own). */
    public void closeUnpaid(UUID userId) {
        try {
            client.closeUnpaid(userId);
        } catch (RuntimeException e) {
            log.warn("Unpaid orders of a closed account were not cancelled now (they expire on their own): {}", e.getMessage());
        }
    }
}
