package com.waylo.pricingservice.repository;

import com.waylo.pricingservice.domain.ServiceFeeChange;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ServiceFeeChangeRepository extends JpaRepository<ServiceFeeChange, UUID> {

    /** Audit trail, newest first. */
    List<ServiceFeeChange> findTop50ByVerticalOrderByChangedAtDesc(String vertical);
}
