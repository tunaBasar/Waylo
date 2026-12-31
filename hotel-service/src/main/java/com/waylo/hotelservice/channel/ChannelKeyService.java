package com.waylo.hotelservice.channel;

import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.tenant.TenantContext;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Channel API keys (D123 4.4). A key looks like {@code wlc_<16 hex>_<43 chars>}: the first part is the public prefix
 * that finds the row, the whole key is checked against the stored SHA-256. The key itself is returned exactly once
 * by {@link #create} and is never stored or logged.
 */
@Service
public class ChannelKeyService {

    public record Principal(UUID keyId, UUID organizationId, Set<ChannelPermission> permissions) {}

    public record CreatedKey(ChannelApiKey key, String secret) {}

    static final Pattern FORMAT = Pattern.compile("^(wlc_[0-9a-f]{16})_[A-Za-z0-9_-]{43}$");
    private static final Duration LAST_USED_STEP = Duration.ofMinutes(1);

    private final ChannelApiKeyRepository repository;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public ChannelKeyService(ChannelApiKeyRepository repository, Clock clock) {
        this.repository = repository;
        this.clock = clock;
    }

    @Transactional
    public CreatedKey create(UUID organizationId, UUID userId, String name, Set<ChannelPermission> permissions) {
        if (name == null || name.isBlank() || name.strip().length() > 80) {
            throw new IllegalArgumentException("name is required, at most 80 characters");
        }
        if (permissions == null || permissions.isEmpty()) {
            throw new IllegalArgumentException("at least one permission is required");
        }
        byte[] p = new byte[8];
        byte[] s = new byte[32];
        random.nextBytes(p);
        random.nextBytes(s);
        String prefix = "wlc_" + HexFormat.of().formatHex(p);
        String secret = prefix + "_" + Base64.getUrlEncoder().withoutPadding().encodeToString(s);

        ChannelApiKey key = new ChannelApiKey();
        key.setId(UUID.randomUUID());
        key.setOrganizationId(organizationId);
        key.setName(name.strip());
        key.setKeyPrefix(prefix);
        key.setKeyHash(sha256(secret));
        key.setPermissions(ChannelPermission.csv(permissions));
        key.setCreatedBy(userId);
        key.setCreatedAt(Instant.now(clock));
        repository.save(key);
        return new CreatedKey(key, secret);
    }

    @Transactional(readOnly = true)
    public List<ChannelApiKey> list(UUID organizationId) {
        return repository.findByOrganizationIdOrderByCreatedAtDesc(organizationId);
    }

    @Transactional
    public ChannelApiKey revoke(UUID organizationId, UUID userId, UUID keyId) {
        ChannelApiKey key = repository.findByIdAndOrganizationId(keyId, organizationId)
                .orElseThrow(() -> new ResourceNotFoundException("ChannelApiKey", "id", keyId));
        if (key.getRevokedAt() == null) {
            key.setRevokedAt(Instant.now(clock));
            key.setRevokedBy(userId);
            repository.save(key);
        }
        return key;
    }

    /**
     * Checks the key, then narrows the request's database context to the key's organization (RLS partner mode).
     * Any earlier context of the request (for example ADMIN from a forged role header) is dropped first.
     * Not transactional on purpose: the context is reset before the lookup's own transaction starts.
     */
    public Principal authenticate(String rawKey) {
        TenantContext.set(TenantContext.Mode.PUBLIC);
        if (rawKey == null) {
            throw new ChannelAuthException("API_KEY_MISSING", "Send the key in the X-Api-Key header");
        }
        var m = FORMAT.matcher(rawKey.strip());
        if (!m.matches()) {
            throw new ChannelAuthException("API_KEY_INVALID", "The API key is not valid");
        }
        ChannelApiKey key = repository.findByKeyPrefix(m.group(1)).orElse(null);
        boolean ok = key != null && MessageDigest.isEqual(
                sha256(rawKey.strip()).getBytes(StandardCharsets.US_ASCII), key.getKeyHash().getBytes(StandardCharsets.US_ASCII));
        if (!ok) {
            throw new ChannelAuthException("API_KEY_INVALID", "The API key is not valid");
        }
        if (key.getRevokedAt() != null) {
            throw new ChannelAuthException("API_KEY_REVOKED", "The API key was revoked");
        }
        TenantContext.authorizePartner(key.getOrganizationId());
        return new Principal(key.getId(), key.getOrganizationId(), ChannelPermission.parse(key.getPermissions()));
    }

    /** Runs in the key's partner context; written at most once a minute per key. */
    @Transactional
    public void touch(UUID keyId) {
        repository.findById(keyId).ifPresent(k -> {
            Instant now = Instant.now(clock);
            if (k.getLastUsedAt() == null || k.getLastUsedAt().plus(LAST_USED_STEP).isBefore(now)) {
                k.setLastUsedAt(now);
                repository.save(k);
            }
        });
    }

    static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
