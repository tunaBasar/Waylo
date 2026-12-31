package com.waylo.paymentservice.repository;

import com.waylo.paymentservice.domain.PayoutDaySetting;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PayoutDaySettingRepository extends JpaRepository<PayoutDaySetting, Short> {}
