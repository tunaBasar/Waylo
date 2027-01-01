package com.waylo.crmservice.repository;

import com.waylo.crmservice.domain.Traveller;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface TravellerRepository extends JpaRepository<Traveller, UUID> {

    List<Traveller> findByCustomerId(UUID customerId);

    Optional<Traveller> findByIdAndCustomerId(UUID id, UUID customerId);

    long countByCustomerId(UUID customerId);

    /** D144 2: everything of a closed account (USER_DELETED), in one statement; idempotent. */
    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query("delete from Traveller x where x.customerId = :customerId")
    int deleteAllOfCustomer(@org.springframework.data.repository.query.Param("customerId") java.util.UUID customerId);
}
