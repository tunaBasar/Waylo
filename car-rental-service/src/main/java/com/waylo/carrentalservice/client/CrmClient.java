package com.waylo.carrentalservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.UUID;

/**
 * crm-service buyer data, read only while a partner opens his rental list (feedback 2027-01-01 s2, item 30): the phone of
 * the customer's profile. Never stored in car-rental, never logged. Signed X-Service-Token added globally.
 */
@FeignClient(name = "crm-service", contextId = "carCrmBuyerClient", path = "/internal/customers")
public interface CrmClient {

    @GetMapping("/{userId}/buyer")
    Envelope<Buyer> buyer(@PathVariable("userId") UUID userId);

    record Envelope<T>(boolean success, T data, String message) {}

    /** Personal data: only the phone is used. */
    record Buyer(UUID userId, String firstName, String lastName, String email, String phone, String billingAddress,
                 String billingCity) {
        @Override
        public String toString() { return "Buyer[userId=" + userId + "]"; }
    }
}
