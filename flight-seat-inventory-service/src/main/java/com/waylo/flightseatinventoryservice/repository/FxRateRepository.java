package com.waylo.flightseatinventoryservice.repository;

import com.waylo.flightseatinventoryservice.domain.FxRate;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface FxRateRepository extends JpaRepository<FxRate, FxRate.Key> {

    Optional<FxRate> findFirstByCurrencyOrderByRateDateDesc(String currency);
}
