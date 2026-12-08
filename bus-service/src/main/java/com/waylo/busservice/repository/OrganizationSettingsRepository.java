package com.waylo.busservice.repository;

import com.waylo.busservice.domain.OrganizationSettings;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface OrganizationSettingsRepository extends JpaRepository<OrganizationSettings, UUID> {

    /** Section 4 default when the company never saved its settings. */
    default boolean allowsMixedNeighbours(UUID organizationId) {
        return findById(organizationId).map(s -> s.allowMixedGenderNeighbours).orElse(false);
    }
}
