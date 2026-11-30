package com.waylo.carrentalservice.repository;

import com.waylo.carrentalservice.domain.Branch;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface BranchRepository extends JpaRepository<Branch, UUID> {

    List<Branch> findByOrganizationIdOrderByName(UUID organizationId);

    List<Branch> findByIdIn(Collection<UUID> ids);

    /** All active branches ordered by city, name. The city filter is applied in Java (PlaceSearch.fold) so Turkish letters match. */
    @Query("select b from Branch b where b.active = true order by b.city, b.name")
    List<Branch> findActive();
}
