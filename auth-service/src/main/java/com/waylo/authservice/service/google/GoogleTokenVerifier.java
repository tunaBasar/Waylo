package com.waylo.authservice.service.google;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.LocatorAdapter;
import io.jsonwebtoken.ProtectedHeader;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.security.Key;
import java.time.Instant;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Set;

/**
 * Verifies a Google ID token with the jjwt library against Google's JWKS (no hand-written signature code):
 * RS256 signature, iss in {accounts.google.com, https://accounts.google.com}, aud equal to a configured client id,
 * exp present and in the future, email_verified true. Anything else is a GoogleTokenException.
 */
@Component
public class GoogleTokenVerifier {

    static final Set<String> ISSUERS = Set.of("accounts.google.com", "https://accounts.google.com");

    /**
     * The verified token. hd is Google's hosted-domain claim (Workspace); null for consumer accounts.
     * GOOGLE-SIGNIN-CONTRACT.md 1.5: Google is authoritative for an address only for gmail.com / googlemail.com, or for a
     * Workspace account whose hd equals the e-mail's domain. email_verified is already true here (verify() refuses otherwise).
     */
    public record GoogleIdentity(String subject, String email, String givenName, String familyName, String fullName, String hd) {
        public GoogleIdentity(String subject, String email, String givenName, String familyName, String fullName) {
            this(subject, email, givenName, familyName, fullName, null);
        }

        public boolean authoritative() {
            int at = email.lastIndexOf('@');
            if (at < 0) return false;
            String domain = email.substring(at + 1).trim().toLowerCase(java.util.Locale.ROOT);
            if (domain.equals("gmail.com") || domain.equals("googlemail.com")) return true;
            return hd != null && !hd.isBlank() && hd.trim().equalsIgnoreCase(domain);
        }
    }

    private final GoogleKeyProvider keys;
    private final List<String> clientIds;

    public GoogleTokenVerifier(GoogleKeyProvider keys, @Value("${waylo.auth.google.client-ids:}") String clientIds) {
        this.keys = keys;
        this.clientIds = Arrays.stream(clientIds == null ? new String[0] : clientIds.split(","))
                .map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    /** False when no client id is configured: the whole feature is off (endpoint 404, no button). */
    public boolean enabled() {
        return !clientIds.isEmpty();
    }

    public GoogleIdentity verify(String idToken) {
        return verify(idToken, Instant.now());
    }

    public GoogleIdentity verify(String idToken, Instant now) {
        if (!enabled()) throw new GoogleTokenException("Google sign-in is not configured");
        if (idToken == null || idToken.isBlank()) throw new GoogleTokenException("empty token");
        Claims c;
        try {
            c = Jwts.parser()
                    .keyLocator(new LocatorAdapter<Key>() {
                        @Override
                        protected Key locate(ProtectedHeader header) {
                            if (!"RS256".equals(header.getAlgorithm())) throw new GoogleTokenException("unexpected algorithm");
                            Key k = keys.key(header.getKeyId());
                            if (k == null) throw new GoogleTokenException("unknown key id");
                            return k;
                        }
                    })
                    .clock(() -> Date.from(now))
                    .clockSkewSeconds(30)
                    .build()
                    .parseSignedClaims(idToken)
                    .getPayload();
        } catch (GoogleTokenException e) {
            throw e;
        } catch (JwtException | IllegalArgumentException e) {
            throw new GoogleTokenException("invalid token: " + e.getClass().getSimpleName());
        }
        if (c.getExpiration() == null) throw new GoogleTokenException("no exp");
        if (c.getIssuer() == null || !ISSUERS.contains(c.getIssuer())) throw new GoogleTokenException("bad issuer");
        Set<String> aud = c.getAudience();
        if (aud == null || aud.stream().noneMatch(clientIds::contains)) throw new GoogleTokenException("bad audience");
        Object ev = c.get("email_verified");
        if (!(Boolean.TRUE.equals(ev) || "true".equals(ev))) throw new GoogleTokenException("email not verified");
        String email = c.get("email", String.class);
        if (email == null || email.isBlank()) throw new GoogleTokenException("no email");
        if (c.getSubject() == null || c.getSubject().isBlank()) throw new GoogleTokenException("no subject");
        return new GoogleIdentity(c.getSubject(), email.trim().toLowerCase(java.util.Locale.ROOT),
                c.get("given_name", String.class), c.get("family_name", String.class), c.get("name", String.class),
                c.get("hd", String.class));
    }
}
