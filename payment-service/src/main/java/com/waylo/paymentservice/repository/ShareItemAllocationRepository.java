package com.waylo.paymentservice.repository;

import com.waylo.paymentservice.domain.ShareItemAllocation;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

/** Split bill share allocations (SPLIT-BILL-CONTRACT.md section 7). */
public interface ShareItemAllocationRepository extends JpaRepository<ShareItemAllocation, UUID> {

    List<ShareItemAllocation> findByPaymentIntentId(UUID paymentIntentId);

    List<ShareItemAllocation> findByOrderIdAndOrderItemId(UUID orderId, UUID orderItemId);
}
