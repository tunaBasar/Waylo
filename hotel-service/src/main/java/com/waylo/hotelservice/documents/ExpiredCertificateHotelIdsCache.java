package com.waylo.hotelservice.documents;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

/**
 * In-memory set of the hotel ids whose APPROVED tourism certificates are all expired
 * (PARTNER-ONBOARDING-CONTRACT 1.8). The set is shared by all requests, so it is refreshed only on a scheduler
 * thread (no TenantContext, therefore SERVICE mode: the row-level security of hotel_documents shows every row).
 * Request threads only read the current immutable snapshot and never query. The rule fails open: until the first
 * refresh succeeds, and after a failed refresh, the previous snapshot (initially empty) is used and a warning is
 * logged, so a database problem never hides the catalogue.
 */
@Component
public class ExpiredCertificateHotelIdsCache {

    private static final Logger log = LoggerFactory.getLogger(ExpiredCertificateHotelIdsCache.class);
    private static final ZoneId ZONE = ZoneId.of("Europe/Istanbul");

    private final HotelDocumentRepository documents;
    private final Clock clock;

    private volatile Set<UUID> current = Set.of();
    private volatile boolean warnedBeforeFirstRefresh;
    private volatile boolean loaded;

    public ExpiredCertificateHotelIdsCache(HotelDocumentRepository documents, Clock clock) {
        this.documents = documents;
        this.clock = clock;
    }

    /** Hotel ids to treat as not public. Never null, never queries. */
    public Set<UUID> get() {
        if (!loaded && !warnedBeforeFirstRefresh) {
            warnedBeforeFirstRefresh = true;
            log.warn("Expired tourism certificate set not loaded yet, not delisting any hotel until the first refresh");
        }
        return current;
    }

    public boolean isExpired(UUID hotelId) {
        return hotelId != null && get().contains(hotelId);
    }

    @Scheduled(initialDelayString = "${hotel.public-projection.expired-certificate-initial-delay-ms:2000}",
            fixedDelayString = "${hotel.public-projection.expired-certificate-refresh-ms:30000}")
    @Transactional(readOnly = true)
    public void refresh() {
        try {
            LocalDate today = LocalDate.now(clock.withZone(ZONE));
            current = Set.copyOf(new HashSet<>(documents.findHotelIdsWithOnlyExpiredApprovedTourism(today)));
            loaded = true;
        } catch (RuntimeException e) {
            log.warn("Failed to refresh hotels with expired tourism certificates, keeping the previous set: {}", e.getMessage());
        }
    }
}
