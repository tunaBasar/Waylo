package com.waylo.paymentservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.UUID;

/** crm-service internal buyer data of a hosted payment (IYZICO-CONTRACT.md 3.1). Signed X-Service-Token added globally. */
@FeignClient(name = "crm-service", contextId = "crmBuyerClient", path = "/internal/customers")
public interface CrmClient {

    @GetMapping("/{userId}/buyer")
    Envelope<Buyer> buyer(@PathVariable("userId") UUID userId);

    record Envelope<T>(boolean success, T data, String message) {}

    /** Personal data: never logged. */
    record Buyer(UUID userId, String firstName, String lastName, String email, String phone, String billingAddress,
                 String billingCity) {
        @Override
        public String toString() { return "Buyer[userId=" + userId + "]"; }
    }
}
