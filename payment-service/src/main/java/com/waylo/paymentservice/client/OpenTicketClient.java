package com.waylo.paymentservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/** pricing-service open-ticket coupons (BUS-COMPLIANCE-CONTRACT.md 10.2). Signed X-Service-Token is added globally. */
@FeignClient(name = "pricing-service", contextId = "openTicketClient", path = "/internal/pricing/open-tickets")
public interface OpenTicketClient {

    /** Coupons past their validity that were never used. */
    @GetMapping("/expired")
    List<OpenTicket> expired();

    record OpenTicket(String code, BigDecimal amount, String currency, UUID sourceOrderId, boolean used) {}
}
