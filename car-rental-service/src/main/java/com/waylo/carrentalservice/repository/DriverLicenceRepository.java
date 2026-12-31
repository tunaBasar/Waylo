package com.waylo.carrentalservice.repository;

import com.waylo.carrentalservice.domain.DriverLicence;
import com.waylo.carrentalservice.domain.LicenceStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DriverLicenceRepository extends JpaRepository<DriverLicence, UUID> {

    Optional<DriverLicence> findByUserId(UUID userId);

    /** Oldest waiting upload first (submitted_at = latest upload, V12). */
    List<DriverLicence> findByStatusOrderBySubmittedAt(LicenceStatus status);

    List<DriverLicence> findAllByOrderBySubmittedAtDesc();
}
