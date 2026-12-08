package com.waylo.pricingservice.repository;

import com.waylo.pricingservice.domain.PromoCode;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PromoCodeRepository extends JpaRepository<PromoCode, UUID> {

    Optional<PromoCode> findByCode(String code);

    /** Open tickets (BUS-COMPLIANCE section 5.2): one per cancelled purchase, listed per customer. */
    Optional<PromoCode> findBySourceOrderId(UUID sourceOrderId);

    /** BUS-COMPLIANCE 10.2: open-ticket coupons past their validity (the caller keeps only the unused ones). */
    List<PromoCode> findBySourceOrderIdIsNotNullAndValidUntilBefore(java.time.LocalDateTime before);

    List<PromoCode> findByCustomerIdAndSourceOrderIdIsNotNullOrderByValidUntilDesc(String customerId);

    List<PromoCode> findByCampaignId(UUID campaignId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
        SELECT pc FROM PromoCode pc
        WHERE pc.code = :code
        """)
    Optional<PromoCode> findByCodeWithLock(@Param("code") String code);

    @Modifying
    @Query("""
        UPDATE PromoCode pc SET pc.usesCount = pc.usesCount + 1
        WHERE pc.code = :code AND pc.usesCount < COALESCE(pc.maxUsesTotal, 2147483647)
        """)
    int incrementUsage(@Param("code") String code);

    @Modifying
    @Query("""
        UPDATE PromoCode pc SET pc.usesCount = pc.usesCount + 1
        WHERE pc.code = :code AND pc.usesCount < COALESCE(pc.maxUsesTotal, 2147483647)
        """)
    int incrementUsageWithLock(@Param("code") String code);
}
