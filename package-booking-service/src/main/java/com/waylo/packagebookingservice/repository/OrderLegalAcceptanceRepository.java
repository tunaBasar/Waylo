package com.waylo.packagebookingservice.repository;

import com.waylo.packagebookingservice.domain.OrderLegalAcceptance;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface OrderLegalAcceptanceRepository extends JpaRepository<OrderLegalAcceptance, UUID> {

    List<OrderLegalAcceptance> findByOrderIdAndUserIdOrderByAcceptedAtAsc(UUID orderId, UUID userId);
}
