package com.waylo.packagebookingservice.repository;

import com.waylo.packagebookingservice.domain.OrderInvoice;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface OrderInvoiceRepository extends JpaRepository<OrderInvoice, UUID> {
}
