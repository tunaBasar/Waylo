package com.waylo.busservice.repository;

import com.waylo.busservice.domain.SeatBlock;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SeatBlockRepository extends JpaRepository<SeatBlock, UUID> {

    List<SeatBlock> findByTripIdAndReleasedAtIsNullOrderBySeatNo(UUID tripId);
}
