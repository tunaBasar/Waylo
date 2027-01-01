package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.exception.ConflictException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Base64;

/**
 * DUFFEL offer ids (DUFFEL-ADAPTER-CONTRACT.md 2.3): "DFL." + base64url(duffelOfferId|tryTotal|supplierCurrency|
 * supplierTotal|fxRate|fxDate|expiresEpoch) + "." + base64url(HMAC-SHA256), signed with the offer secret so the TRY
 * price cannot be altered by a client.
 */
public final class DuffelOfferCodec {

    public static final String PREFIX = "DFL.";

    public record Token(String duffelOfferId, BigDecimal tryTotal, String supplierCurrency, BigDecimal supplierTotal,
                        BigDecimal fxRate, LocalDate fxDate, Instant expiresAt) {}

    private final byte[] key;

    public DuffelOfferCodec(String secret) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException("Offer signing secret must be configured");
        }
        this.key = secret.getBytes(StandardCharsets.UTF_8);
    }

    public static boolean isDuffel(String offerId) {
        return offerId != null && offerId.startsWith(PREFIX);
    }

    public String encode(Token t) {
        String payload = String.join("|", t.duffelOfferId(), t.tryTotal().toPlainString(), t.supplierCurrency(),
                t.supplierTotal().toPlainString(), t.fxRate().toPlainString(), t.fxDate().toString(),
                Long.toString(t.expiresAt().getEpochSecond()));
        Base64.Encoder b64 = Base64.getUrlEncoder().withoutPadding();
        return PREFIX + b64.encodeToString(payload.getBytes(StandardCharsets.UTF_8)) + "." + b64.encodeToString(sign(payload));
    }

    /** INVALID_OFFER when unreadable or tampered, OFFER_EXPIRED when past its expiry. */
    public Token decode(String offerId, Instant now) {
        return decode(offerId, now, true);
    }

    private Token decode(String offerId, Instant now, boolean checkExpiry) {
        if (!isDuffel(offerId)) throw invalid();
        String rest = offerId.substring(PREFIX.length());
        int dot = rest.indexOf('.');
        if (dot <= 0 || dot == rest.length() - 1) throw invalid();
        String payload;
        byte[] sig;
        try {
            payload = new String(Base64.getUrlDecoder().decode(rest.substring(0, dot)), StandardCharsets.UTF_8);
            sig = Base64.getUrlDecoder().decode(rest.substring(dot + 1));
        } catch (IllegalArgumentException e) {
            throw invalid();
        }
        if (!MessageDigest.isEqual(sig, sign(payload))) throw invalid();
        String[] p = payload.split("\\|");
        if (p.length != 7) throw invalid();
        Token t;
        try {
            t = new Token(p[0], new BigDecimal(p[1]), p[2], new BigDecimal(p[3]), new BigDecimal(p[4]),
                    LocalDate.parse(p[5]), Instant.ofEpochSecond(Long.parseLong(p[6])));
        } catch (RuntimeException e) {
            throw invalid();
        }
        if (checkExpiry && !t.expiresAt().isAfter(now)) {
            throw new ConflictException("OFFER_EXPIRED", "Offer expired, search again");
        }
        return t;
    }

    /** i2-4: the signed token even after its expiry, to search the same flight again (the signature is still checked). */
    public Token decodeIgnoringExpiry(String offerId) {
        return decode(offerId, Instant.EPOCH, false);
    }

    private byte[] sign(String payload) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            // domain separation from INTERNAL offer ids signed with the same secret
            mac.update(PREFIX.getBytes(StandardCharsets.UTF_8));
            return mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static BusinessRuleException invalid() {
        return new BusinessRuleException("INVALID_OFFER", "Offer id is not valid");
    }
}
