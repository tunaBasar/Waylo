package com.waylo.packagebookingservice.tour;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TourAttendanceRepository extends JpaRepository<TourAttendance, UUID> {
    List<TourAttendance> findByHoldIdIn(Collection<UUID> holdIds);
    Optional<TourAttendance> findByHoldIdAndPassengerIndex(UUID holdId, int passengerIndex);
}
