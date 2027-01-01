package com.waylo.hotelservice.ownsale;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface OwnSaleRepository extends JpaRepository<OwnSale, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM OwnSale s WHERE s.id = :id AND s.hotelId = :hotelId")
    Optional<OwnSale> lockByIdAndHotelId(@Param("id") UUID id, @Param("hotelId") UUID hotelId);

    /** Sales whose stay overlaps [from, to] (to inclusive, a stay date). */
    @Query("SELECT s FROM OwnSale s WHERE s.hotelId = :hotelId AND s.checkIn <= :to AND s.checkOut > :from "
            + "ORDER BY s.checkIn, s.createdAt")
    List<OwnSale> findOverlapping(@Param("hotelId") UUID hotelId,
                                  @Param("from") LocalDate from,
                                  @Param("to") LocalDate to);

    /** D133: clear the guest data of stays that ended before {@code before}; returns the rows changed. */
    @org.springframework.data.jpa.repository.Modifying
    @Query("UPDATE OwnSale s SET s.guestName = null, s.guestPhone = null, s.note = null, s.guestDataClearedAt = :now "
            + "WHERE s.checkOut < :before AND s.guestDataClearedAt IS NULL")
    int clearGuestData(@Param("before") LocalDate before, @Param("now") java.time.Instant now);
}
