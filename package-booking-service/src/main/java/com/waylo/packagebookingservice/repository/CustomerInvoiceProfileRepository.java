package com.waylo.packagebookingservice.repository;

import com.waylo.packagebookingservice.domain.CustomerInvoiceProfile;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface CustomerInvoiceProfileRepository extends JpaRepository<CustomerInvoiceProfile, UUID> {
}
