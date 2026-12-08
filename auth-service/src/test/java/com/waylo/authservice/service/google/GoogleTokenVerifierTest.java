package com.waylo.authservice.service.google;

import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PublicKey;
import java.time.Instant;
import java.util.Date;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** GOOGLE-SIGNIN-CONTRACT.md 1.1: signature, iss, aud, exp and email_verified are each mandatory. */
class GoogleTokenVerifierTest {

    private static final String CLIENT = "web-client.apps.googleusercontent.com";
    private static final String ANDROID = "android-client.apps.googleusercontent.com";
    private static final Instant NOW = Instant.parse("2026-12-08T10:00:00Z");

    private static KeyPair good;
    private static KeyPair other;

    @BeforeAll
    static void keys() throws Exception {
        KeyPairGenerator g = KeyPairGenerator.getInstance("RSA");
        g.initialize(2048);
        good = g.generateKeyPair();
        other = g.generateKeyPair();
    }

    private static GoogleKeyProvider provider() {
        return kid -> "kid-1".equals(kid) ? good.getPublic() : (PublicKey) null;
    }

    private static GoogleTokenVerifier verifier() {
        return new GoogleTokenVerifier(provider(), CLIENT + "," + ANDROID);
    }

    private static io.jsonwebtoken.JwtBuilder base() {
        return Jwts.builder()
                .header().keyId("kid-1").and()
                .issuer("https://accounts.google.com")
                .audience().add(CLIENT).and()
                .subject("1234567890")
                .expiration(Date.from(NOW.plusSeconds(600)))
                .claims(Map.of("email", "Ece.K@Example.com", "email_verified", true, "given_name", "Ece", "family_name", "Kaya"));
    }

    private static String sign(io.jsonwebtoken.JwtBuilder b, KeyPair kp) {
        return b.signWith(kp.getPrivate(), Jwts.SIG.RS256).compact();
    }

    @Test
    void validToken_isAccepted_andEmailIsLowerCased() {
        var id = verifier().verify(sign(base(), good), NOW);
        assertThat(id.subject()).isEqualTo("1234567890");
        assertThat(id.email()).isEqualTo("ece.k@example.com");
        assertThat(id.givenName()).isEqualTo("Ece");
    }

    @Test
    void hostedDomainIsExposed_andDecidesWhetherGoogleIsAuthoritative() {
        // consumer account on a custom domain: no hd claim, Google is not authoritative for the address
        var plain = verifier().verify(sign(base(), good), NOW);
        assertThat(plain.hd()).isNull();
        assertThat(plain.authoritative()).isFalse();
        // Workspace account: hd equal to the e-mail domain (case-insensitive)
        var workspace = verifier().verify(sign(base().claim("hd", "Example.com"), good), NOW);
        assertThat(workspace.hd()).isEqualTo("Example.com");
        assertThat(workspace.authoritative()).isTrue();
        // hd of another domain than the address
        assertThat(verifier().verify(sign(base().claim("hd", "another.org"), good), NOW).authoritative()).isFalse();
        // gmail.com and googlemail.com need no hd
        assertThat(verifier().verify(sign(base().claim("email", "Ece@GMAIL.com"), good), NOW).authoritative()).isTrue();
        assertThat(verifier().verify(sign(base().claim("email", "ece@googlemail.com"), good), NOW).authoritative()).isTrue();
    }

    @Test
    void bothIssuerSpellingsAndTheAndroidAudienceAreAccepted() {
        assertThat(verifier().verify(sign(base().issuer("accounts.google.com"), good), NOW)).isNotNull();
        assertThat(verifier().verify(sign(base().audience().add(ANDROID).and(), good), NOW)).isNotNull();
    }

    @Test
    void badSignature_isRejected() {
        assertThatThrownBy(() -> verifier().verify(sign(base(), other), NOW)).isInstanceOf(GoogleTokenException.class);
    }

    @Test
    void unknownKeyId_isRejected() {
        String t = sign(Jwts.builder().header().keyId("kid-x").and().issuer("https://accounts.google.com")
                .audience().add(CLIENT).and().subject("s").expiration(Date.from(NOW.plusSeconds(60)))
                .claims(Map.of("email", "a@b.com", "email_verified", true)), good);
        assertThatThrownBy(() -> verifier().verify(t, NOW)).isInstanceOf(GoogleTokenException.class);
    }

    @Test
    void wrongIssuer_isRejected() {
        assertThatThrownBy(() -> verifier().verify(sign(base().issuer("https://evil.example.com"), good), NOW))
                .isInstanceOf(GoogleTokenException.class).hasMessageContaining("issuer");
    }

    @Test
    void wrongAudience_isRejected() {
        String t = sign(Jwts.builder().header().keyId("kid-1").and().issuer("https://accounts.google.com")
                .audience().add("someone-elses-client").and().subject("s").expiration(Date.from(NOW.plusSeconds(60)))
                .claims(Map.of("email", "a@b.com", "email_verified", true)), good);
        assertThatThrownBy(() -> verifier().verify(t, NOW)).isInstanceOf(GoogleTokenException.class).hasMessageContaining("audience");
    }

    @Test
    void expiredToken_isRejected() {
        assertThatThrownBy(() -> verifier().verify(sign(base().expiration(Date.from(NOW.minusSeconds(3600))), good), NOW))
                .isInstanceOf(GoogleTokenException.class);
    }

    @Test
    void tokenWithoutExpiry_isRejected() {
        String t = sign(Jwts.builder().header().keyId("kid-1").and().issuer("https://accounts.google.com")
                .audience().add(CLIENT).and().subject("s").claims(Map.of("email", "a@b.com", "email_verified", true)), good);
        assertThatThrownBy(() -> verifier().verify(t, NOW)).isInstanceOf(GoogleTokenException.class);
    }

    @Test
    void unverifiedEmail_isRejected() {
        assertThatThrownBy(() -> verifier().verify(sign(base().claim("email_verified", false), good), NOW))
                .isInstanceOf(GoogleTokenException.class).hasMessageContaining("verified");
        String missing = sign(Jwts.builder().header().keyId("kid-1").and().issuer("https://accounts.google.com")
                .audience().add(CLIENT).and().subject("s").expiration(Date.from(NOW.plusSeconds(60)))
                .claims(Map.of("email", "a@b.com")), good);
        assertThatThrownBy(() -> verifier().verify(missing, NOW)).isInstanceOf(GoogleTokenException.class);
    }

    @Test
    void unsignedAndGarbageTokens_areRejected() {
        String unsigned = Jwts.builder().issuer("https://accounts.google.com").audience().add(CLIENT).and().subject("s")
                .expiration(Date.from(NOW.plusSeconds(60))).claims(Map.of("email", "a@b.com", "email_verified", true)).compact();
        assertThatThrownBy(() -> verifier().verify(unsigned, NOW)).isInstanceOf(GoogleTokenException.class);
        assertThatThrownBy(() -> verifier().verify("not.a.jwt", NOW)).isInstanceOf(GoogleTokenException.class);
        assertThatThrownBy(() -> verifier().verify("", NOW)).isInstanceOf(GoogleTokenException.class);
    }

    @Test
    void noConfiguredClientId_meansDisabled() {
        GoogleTokenVerifier off = new GoogleTokenVerifier(provider(), " , ");
        assertThat(off.enabled()).isFalse();
        assertThatThrownBy(() -> off.verify(sign(base(), good), NOW)).isInstanceOf(GoogleTokenException.class);
        assertThat(verifier().enabled()).isTrue();
    }
}
