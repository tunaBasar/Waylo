package com.waylo.crmservice.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;

/**
 * DECISIONS-3112-CONTRACT 7.4: AES-256-GCM for group passenger rows at rest (pattern of payment-service IbanCrypto: random
 * 12 byte IV prefixed, base64). Key: WAYLO_CRM_PASSENGER_KEY, base64 of exactly 32 bytes. Without a key the service still
 * starts (the rest of crm must not depend on it) but the passenger list answers 503 and stores nothing. A malformed key
 * fails the start. Plain values never reach a log.
 */
@Component
public class PassengerCrypto {

    private static final Logger log = LoggerFactory.getLogger(PassengerCrypto.class);
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;

    private final SecretKeySpec key;
    private final SecureRandom random = new SecureRandom();

    public PassengerCrypto(@Value("${waylo.crm.passenger-key:}") String base64Key) {
        if (base64Key == null || base64Key.isBlank()) {
            log.warn("WAYLO_CRM_PASSENGER_KEY is not set: group passenger lists are disabled");
            this.key = null;
            return;
        }
        byte[] raw;
        try {
            raw = Base64.getDecoder().decode(base64Key.trim());
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("WAYLO_CRM_PASSENGER_KEY must be valid base64 of exactly 32 bytes");
        }
        if (raw.length != 32) throw new IllegalStateException("WAYLO_CRM_PASSENGER_KEY must be base64 of exactly 32 bytes");
        this.key = new SecretKeySpec(raw, "AES");
    }

    public boolean enabled() {
        return key != null;
    }

    public String encrypt(String plain) {
        requireKey();
        try {
            byte[] iv = new byte[IV_BYTES];
            random.nextBytes(iv);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            byte[] ct = c.doFinal(plain.getBytes(StandardCharsets.UTF_8));
            byte[] out = new byte[IV_BYTES + ct.length];
            System.arraycopy(iv, 0, out, 0, IV_BYTES);
            System.arraycopy(ct, 0, out, IV_BYTES, ct.length);
            return Base64.getEncoder().encodeToString(out);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Passenger encryption failed");
        }
    }

    public String decrypt(String ciphertext) {
        requireKey();
        try {
            byte[] in = Base64.getDecoder().decode(ciphertext);
            if (in.length <= IV_BYTES) throw new IllegalStateException("Passenger decryption failed");
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, in, 0, IV_BYTES));
            return new String(c.doFinal(in, IV_BYTES, in.length - IV_BYTES), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new IllegalStateException("Passenger decryption failed");
        }
    }

    private void requireKey() {
        if (key == null) throw new IllegalStateException("Passenger key missing");
    }
}
