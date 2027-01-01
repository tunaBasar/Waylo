package com.waylo.carrentalservice.repository;

import com.waylo.carrentalservice.domain.CategoryRateSeason;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface CategoryRateSeasonRepository extends JpaRepository<CategoryRateSeason, UUID> {

    List<CategoryRateSeason> findByRateIdOrderByValidFrom(UUID rateId);

    List<CategoryRateSeason> findByRateIdInOrderByValidFrom(Collection<UUID> rateIds);

    /** Seasons of a rate that touch [from, to]: the only ones a rental of that period can use. */
    @Query("select s from CategoryRateSeason s where s.rateId = :rate and s.validFrom <= :to and s.validTo >= :from "
            + "order by s.validFrom")
    List<CategoryRateSeason> touching(@Param("rate") UUID rateId, @Param("from") LocalDate from, @Param("to") LocalDate to);

    long countByRateId(UUID rateId);
}
