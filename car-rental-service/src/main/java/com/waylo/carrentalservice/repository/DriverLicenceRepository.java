package com.waylo.carrentalservice.repository;

import com.waylo.carrentalservice.domain.DriverLicence;
import com.waylo.carrentalservice.domain.LicenceStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DriverLicenceRepository extends JpaRepository<DriverLicence, UUID> {

    Optional<DriverLicence> findByUserId(UUID userId);

    List<DriverLicence> findByStatusOrderByCreatedAt(LicenceStatus status);

    List<DriverLicence> findAllByOrderByCreatedAtDesc();
}
