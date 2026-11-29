package com.waylo.packagebookingservice.repository;

import com.waylo.packagebookingservice.domain.OrderSplitShare;
import com.waylo.packagebookingservice.domain.SplitShareStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface OrderSplitShareRepository extends JpaRepository<OrderSplitShare, UUID> {

    List<OrderSplitShare> findByOrderIdOrderByCreatedAtAsc(UUID orderId);

    List<OrderSplitShare> findByParticipantIdAndStatusIn(UUID participantId, Collection<SplitShareStatus> statuses);

    boolean existsByOrderIdAndParticipantIdAndStatusIn(UUID orderId, UUID participantId, Collection<SplitShareStatus> statuses);
}
