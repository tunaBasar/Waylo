package com.waylo.authservice.service.google;

/** The Google ID token was rejected (signature, issuer, audience, expiry or unverified e-mail). The message is for logs only. */
public class GoogleTokenException extends RuntimeException {
    public GoogleTokenException(String message) {
        super(message);
    }
}
