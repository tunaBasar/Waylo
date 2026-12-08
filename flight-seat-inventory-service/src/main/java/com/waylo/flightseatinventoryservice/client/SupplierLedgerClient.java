package com.waylo.flightseatinventoryservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * payment-service supplier ledger (FLIGHT-SUPPLIER-CONTRACT.md 3.1). Signed X-Service-Token is added by
 * service-auth-common; payment-service allows flight-seat-inventory-service on both routes.
 */
@FeignClient(name = "payment-service", contextId = "supplierLedger", path = "/internal")
public interface SupplierLedgerClient {

    record Movement(String supplier, UUID orderId, UUID orderItemId, BigDecimal amount, String currency,
                    String idempotencyKey) {}

    /** 422 SUPPLIER_BALANCE_INSUFFICIENT when the balance is below the amount. */
    @PostMapping("/supplier-payouts")
    void payout(@RequestBody Movement movement);

    @PostMapping("/supplier-credits")
    void credit(@RequestBody Movement movement);
}
