package com.waylo.carrentalservice.repository;

import com.waylo.carrentalservice.domain.CarCategory;
import com.waylo.carrentalservice.domain.CategoryRate;
import com.waylo.carrentalservice.domain.CategoryRateSeason;
import com.waylo.carrentalservice.domain.Transmission;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CategoryRateRepository extends JpaRepository<CategoryRate, UUID> {

    List<CategoryRate> findByOrganizationId(UUID organizationId);

    List<CategoryRate> findByBranchId(UUID branchId);

    Optional<CategoryRate> findByBranchIdAndCategoryAndTransmission(UUID branchId, CarCategory category, Transmission transmission);

    /** D125: seasons of the rate touching [from, to] (here so that offer and hold keep their constructors). */
    @Query("select s from CategoryRateSeason s where s.rateId = :rate and s.validFrom <= :to and s.validTo >= :from "
            + "order by s.validFrom")
    List<CategoryRateSeason> seasonsTouching(@Param("rate") UUID rateId, @Param("from") LocalDate from,
                                             @Param("to") LocalDate to);

    /** D125: the rate rows a season write locks first, in id order (no deadlock between two bulk writes). */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from CategoryRate r where r.id in :ids order by r.id")
    List<CategoryRate> lockByIds(@Param("ids") java.util.Collection<UUID> ids);
}
