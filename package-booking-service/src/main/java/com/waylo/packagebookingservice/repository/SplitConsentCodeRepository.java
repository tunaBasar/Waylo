package com.waylo.packagebookingservice.repository;

import com.waylo.packagebookingservice.domain.SplitConsentCode;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface SplitConsentCodeRepository extends JpaRepository<SplitConsentCode, UUID> {

    /** The active code of a share and payer (at most one, unique partial index). */
    Optional<SplitConsentCode> findFirstByShareIdAndPayerIdAndUsedAtIsNull(UUID shareId, UUID payerId);

    /** Requests of a payer for one share since the given instant (rolling-window abuse limit). */
    long countByShareIdAndPayerIdAndCreatedAtAfter(UUID shareId, UUID payerId, java.time.Instant since);
}
