package com.waylo.packagebookingservice.repository;

import com.waylo.packagebookingservice.domain.DateChange;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DateChangeRepository extends JpaRepository<DateChange, UUID> {
    Optional<DateChange> findFirstByOldItemIdAndStatus(UUID oldItemId, DateChange.Status status);
    boolean existsByNewOrderId(UUID newOrderId);
    List<DateChange> findByCustomerIdAndStatusOrderByCreatedAtDesc(UUID customerId, DateChange.Status status);
}
