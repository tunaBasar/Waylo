package com.waylo.carrentalservice.repository;

import com.waylo.carrentalservice.domain.RentalReturn;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RentalReturnRepository extends JpaRepository<RentalReturn, UUID> {

    List<RentalReturn> findByRentalIdOrderByVersionAsc(UUID rentalId);

    Optional<RentalReturn> findFirstByRentalIdOrderByVersionDesc(UUID rentalId);

    @Query("select distinct r.rentalId from RentalReturn r where r.rentalId in :ids")
    List<UUID> rentalIdsWithReturn(@Param("ids") Collection<UUID> rentalIds);

    /** [rentalId, last returnedAt] of the rentals that have a recorded return. */
    @Query("select r.rentalId, max(r.returnedAt) from RentalReturn r where r.rentalId in :ids group by r.rentalId")
    List<Object[]> lastReturnedAt(@Param("ids") Collection<UUID> rentalIds);

    /** [rentalId, first createdAt] of the rentals with a recorded return, one query for a whole list. */
    @Query("select r.rentalId, min(r.createdAt) from RentalReturn r where r.rentalId in :ids group by r.rentalId")
    List<Object[]> firstRecordedAt(@Param("ids") Collection<UUID> rentalIds);
}
