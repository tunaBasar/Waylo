package com.waylo.authservice.repository;

import com.waylo.authservice.domain.EmailCode;
import com.waylo.authservice.domain.EmailCodePurpose;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface EmailCodeRepository extends JpaRepository<EmailCode, UUID> {

    Optional<EmailCode> findFirstByUserIdAndPurposeOrderByCreatedAtDesc(UUID userId, EmailCodePurpose purpose);

    /** Same row as above, but row-locked until the transaction ends: parallel wrong attempts are counted one by one. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<EmailCode> findTopByUserIdAndPurposeOrderByCreatedAtDesc(UUID userId, EmailCodePurpose purpose);

    @Modifying
    @Query("DELETE FROM EmailCode c WHERE c.userId = :userId AND c.purpose = :purpose")
    int deleteAllFor(@Param("userId") UUID userId, @Param("purpose") EmailCodePurpose purpose);

    /** z6: codes that are past their 15 minutes go; a replaced but still young code stays so it can be recognised. */
    @Modifying
    @Query("DELETE FROM EmailCode c WHERE c.userId = :userId AND c.purpose = :purpose AND c.expiresAt <= :now")
    int deleteExpiredFor(@Param("userId") UUID userId, @Param("purpose") EmailCodePurpose purpose, @Param("now") java.time.Instant now);

    java.util.List<EmailCode> findByUserIdAndPurpose(UUID userId, EmailCodePurpose purpose);
}
