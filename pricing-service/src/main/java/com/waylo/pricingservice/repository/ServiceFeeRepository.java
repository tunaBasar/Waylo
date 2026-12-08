package com.waylo.pricingservice.repository;

import com.waylo.pricingservice.domain.ServiceFee;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ServiceFeeRepository extends JpaRepository<ServiceFee, String> { }
