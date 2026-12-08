package com.waylo.busservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

import java.util.List;
import java.util.UUID;

/**
 * package-booking-service internal API (signed service token from service-auth-common). BUS-COMPLIANCE-CONTRACT.md
 * section 5.4: the bus company cancelled a trip, every paid ticket of the order's bus holds is refunded in full.
 */
@FeignClient(name = "package-booking-service", contextId = "busOrderClient", path = "/internal/orders")
public interface OrderClient {

    @PostMapping("/{orderId}/bus-carrier-cancel")
    void busCarrierCancel(@PathVariable("orderId") UUID orderId, @RequestBody CarrierCancel request);

    record CarrierCancel(List<UUID> busHoldIds, String message) { }
}
