package com.waylo.hotelservice.bulkprice;

import com.waylo.hotelservice.domain.DailyRate;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

/** daily_rates rows of a bulk scope. allRoomTypes / allPlans = true ignores the matching id list. */
public interface BulkRateRepository extends JpaRepository<DailyRate, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM DailyRate r WHERE r.hotelId IN :hotels AND r.stayDate BETWEEN :from AND :to "
            + "AND (:allRoomTypes = TRUE OR r.roomTypeId IN :roomTypes) "
            + "AND (:allPlans = TRUE OR r.ratePlanId IN :plans) ORDER BY r.id")
    List<DailyRate> lockScope(@Param("hotels") Collection<UUID> hotels, @Param("from") LocalDate from, @Param("to") LocalDate to,
                              @Param("allRoomTypes") boolean allRoomTypes, @Param("roomTypes") Collection<UUID> roomTypes,
                              @Param("allPlans") boolean allPlans, @Param("plans") Collection<UUID> plans);

    @Query("SELECT r FROM DailyRate r WHERE r.hotelId IN :hotels AND r.stayDate BETWEEN :from AND :to "
            + "AND (:allRoomTypes = TRUE OR r.roomTypeId IN :roomTypes) "
            + "AND (:allPlans = TRUE OR r.ratePlanId IN :plans) ORDER BY r.id")
    List<DailyRate> scope(@Param("hotels") Collection<UUID> hotels, @Param("from") LocalDate from, @Param("to") LocalDate to,
                          @Param("allRoomTypes") boolean allRoomTypes, @Param("roomTypes") Collection<UUID> roomTypes,
                          @Param("allPlans") boolean allPlans, @Param("plans") Collection<UUID> plans);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM DailyRate r WHERE r.id IN :ids ORDER BY r.id")
    List<DailyRate> lockByIds(@Param("ids") Collection<UUID> ids);
}
