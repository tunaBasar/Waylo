package com.waylo.authservice.service.google;

import java.security.PublicKey;

/** Google's signing keys by key id (JWKS). Returns null when the key id is unknown. */
public interface GoogleKeyProvider {
    PublicKey key(String keyId);
}
