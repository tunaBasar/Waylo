package com.waylo.carrentalservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

import java.util.List;
import java.util.UUID;

/**
 * crm-service: the profile phone of customers, read only while a partner opens his rental list (feedback 2027-01-01 s2,
 * item 30), one batch call of at most 200 ids. Never stored in car-rental, never logged. Signed X-Service-Token added
 * globally; short timeouts in application.yml (carCrmPhoneClient).
 */
@FeignClient(name = "crm-service", contextId = "carCrmPhoneClient", path = "/internal/customers")
public interface CrmClient {

    @PostMapping("/phones")
    Envelope<List<Phone>> phones(@RequestBody List<UUID> userIds);

    record Envelope<T>(boolean success, T data, String message) {}

    /** Personal data. */
    record Phone(UUID userId, String phone) {
        @Override
        public String toString() { return "Phone[userId=" + userId + "]"; }
    }
}
