package com.waylo.hotelservice.bulkprice;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface BulkPriceChangeRepository extends JpaRepository<BulkPriceChange, UUID> {

    List<BulkPriceChange> findByOperationIdOrderByStayDate(UUID operationId);
}
