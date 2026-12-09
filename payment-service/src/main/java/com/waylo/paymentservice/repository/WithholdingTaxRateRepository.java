package com.waylo.paymentservice.repository;

import com.waylo.paymentservice.domain.WithholdingTaxRate;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

public interface WithholdingTaxRateRepository extends JpaRepository<WithholdingTaxRate, UUID> {

    /** The rate in force on a day: the row with the greatest valid_from on or before it. */
    Optional<WithholdingTaxRate> findFirstByValidFromLessThanEqualOrderByValidFromDesc(LocalDate day);
}
