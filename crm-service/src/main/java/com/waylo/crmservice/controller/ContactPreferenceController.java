package com.waylo.crmservice.controller;

import com.waylo.crmservice.domain.Customer;
import com.waylo.crmservice.dto.ApiResponse;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import com.waylo.crmservice.repository.CustomerRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** V16 (support block A4): "Bana yalnız yazın, aramayın", the caller's own contact preference. */
@RestController
public class ContactPreferenceController {

    private final CustomerRepository customers;

    public ContactPreferenceController(CustomerRepository customers) {
        this.customers = customers;
    }

    public record ContactPreference(boolean writtenOnly) {}

    @GetMapping("/api/customers/me/contact-preference")
    @Transactional(readOnly = true)
    public ResponseEntity<ApiResponse<ContactPreference>> get(@RequestHeader("X-User-Id") UUID userId) {
        return ResponseEntity.ok(ApiResponse.of(new ContactPreference(customers.findById(userId).map(Customer::isWrittenOnly).orElse(false))));
    }

    @PutMapping("/api/customers/me/contact-preference")
    @Transactional
    public ResponseEntity<ApiResponse<ContactPreference>> put(@RequestHeader("X-User-Id") UUID userId, @RequestBody ContactPreference body) {
        Customer c = customers.findById(userId).orElseThrow(() -> new ResourceNotFoundException("Customer", "id", userId));
        c.setWrittenOnly(body != null && body.writtenOnly());
        customers.save(c);
        return ResponseEntity.ok(ApiResponse.of(new ContactPreference(c.isWrittenOnly())));
    }
}
