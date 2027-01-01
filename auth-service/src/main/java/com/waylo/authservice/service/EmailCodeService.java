package com.waylo.authservice.service;

import com.waylo.authservice.domain.EmailCode;
import com.waylo.authservice.domain.EmailCodePurpose;
import com.waylo.authservice.repository.EmailCodeRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.UUID;

/**
 * D72: 6-digit e-mail codes for verification, password reset and e-mail change.
 * Codes are stored only as HMAC-SHA256 (keyed by a server secret), live 15 minutes, allow 5 wrong attempts,
 * only the newest code per user and purpose counts (an older, replaced one answers REPLACED_MESSAGE and costs no try), and a new one can be requested after 60 seconds.
 */
@Service
public class EmailCodeService {

    public static final Duration TTL = Duration.ofMinutes(15);
    public static final Duration RESEND_COOLDOWN = Duration.ofSeconds(60);
    public static final int MAX_ATTEMPTS = 5;

    public static final String EXPIRED_MESSAGE = "Kodun süresi doldu, yeni kod isteyin.";
    public static final String WRONG_MESSAGE = "Kod hatalı. %d deneme hakkınız kaldı.";
    /** z6: a code that was replaced by "Kodu tekrar gönder"; it does not cost a try of the newest code. */
    public static final String REPLACED_MESSAGE = "Bu kod artık geçerli değil, son gelen kodu yazın.";

    private static final SecureRandom RANDOM = new SecureRandom();

    private final EmailCodeRepository repository;
    private final byte[] secret;

    public EmailCodeService(EmailCodeRepository repository,
                            @Value("${waylo.email-code.secret}") String secret) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException("waylo.email-code.secret must be set");
        }
        this.repository = repository;
        this.secret = secret.getBytes(StandardCharsets.UTF_8);
    }

    /** Result of a check. valid = the code matched and is now used up; otherwise message is the Turkish error. */
    public record Outcome(boolean valid, String message) {
        static final Outcome OK = new Outcome(true, null);
    }

    /**
     * Creates a new code, invalidating older ones of the same user and purpose. Returns the plain code
     * (to be mailed, never logged).
     *
     * @throws CodeResendTooSoonException when the newest code is younger than 60 seconds
     */
    @Transactional
    public String issue(UUID userId, EmailCodePurpose purpose) {
        Instant now = Instant.now();
        repository.findFirstByUserIdAndPurposeOrderByCreatedAtDesc(userId, purpose).ifPresent(previous -> {
            long elapsed = Duration.between(previous.getCreatedAt(), now).getSeconds();
            long left = RESEND_COOLDOWN.getSeconds() - elapsed;
            if (left > 0) {
                throw new CodeResendTooSoonException(left);
            }
        });
        // z6: older codes stay until they expire (only the newest one counts), so an old code gets its own answer
        repository.deleteExpiredFor(userId, purpose, now);
        String code = String.format("%06d", RANDOM.nextInt(1_000_000));
        repository.save(new EmailCode(userId, purpose, hash(userId, purpose, code), now, now.plus(TTL)));
        return code;
    }

    /** Checks a code against the newest one. A wrong attempt is counted and committed with the caller's transaction. */
    @Transactional
    public Outcome verify(UUID userId, EmailCodePurpose purpose, String code) {
        EmailCode current = repository.findTopByUserIdAndPurposeOrderByCreatedAtDesc(userId, purpose).orElse(null);
        Instant now = Instant.now();
        if (current == null || current.getConsumedAt() != null || !current.getExpiresAt().isAfter(now)
                || current.getAttempts() >= MAX_ATTEMPTS) {
            return new Outcome(false, EXPIRED_MESSAGE);
        }
        String candidate = code == null ? "" : code.trim();
        byte[] expected = current.getCodeHash().getBytes(StandardCharsets.US_ASCII);
        byte[] actual = hash(userId, purpose, candidate).getBytes(StandardCharsets.US_ASCII);
        if (MessageDigest.isEqual(expected, actual)) {
            current.setConsumedAt(now);
            repository.save(current);
            return Outcome.OK;
        }
        boolean replaced = repository.findByUserIdAndPurpose(userId, purpose).stream()
                .anyMatch(c -> c != current && c.getExpiresAt().isAfter(now)
                        && MessageDigest.isEqual(c.getCodeHash().getBytes(StandardCharsets.US_ASCII), actual));
        if (replaced) return new Outcome(false, REPLACED_MESSAGE);
        current.setAttempts(current.getAttempts() + 1);
        repository.save(current);
        int left = MAX_ATTEMPTS - current.getAttempts();
        return left > 0 ? new Outcome(false, String.format(WRONG_MESSAGE, left)) : new Outcome(false, EXPIRED_MESSAGE);
    }

    /** HMAC-SHA256 over user, purpose and code, so a hash cannot be replayed for another user or purpose. */
    String hash(UUID userId, EmailCodePurpose purpose, String code) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            byte[] digest = mac.doFinal((userId + ":" + purpose.name() + ":" + code).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HmacSHA256 unavailable", e);
        }
    }
}
