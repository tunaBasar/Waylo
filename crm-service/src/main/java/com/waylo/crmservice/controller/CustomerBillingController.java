package com.waylo.crmservice.controller;

import com.waylo.crmservice.domain.Customer;
import com.waylo.crmservice.dto.ApiResponse;
import com.waylo.crmservice.exception.InvalidRequestException;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import com.waylo.crmservice.repository.CustomerRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * IYZICO-CONTRACT.md 3.1: the buyer data of a hosted payment. Customers save their billing data once
 * (PUT /api/customers/me/billing, own record only); payment-service reads it through the internal buyer endpoint
 * (verified X-Service-Token, CrmAccessFilter). Values are never logged.
 */
@RestController
public class CustomerBillingController {

    private final CustomerRepository customers;

    public CustomerBillingController(CustomerRepository customers) {
        this.customers = customers;
    }

    public record BillingRequest(String phone, String address, String city) {}

    public record BillingResponse(String phone, String address, String city) {}

    public record BuyerResponse(UUID userId, String firstName, String lastName, String email, String phone,
                                String billingAddress, String billingCity) {}

    @PutMapping("/api/customers/me/billing")
    @Transactional
    public ResponseEntity<ApiResponse<BillingResponse>> putBilling(@RequestHeader("X-User-Id") UUID userId,
                                                                   @RequestBody BillingRequest body) {
        Customer c = customers.findById(userId).orElseThrow(() -> new ResourceNotFoundException("Customer", "id", userId));
        String address = body == null || body.address() == null ? "" : body.address().trim();
        String city = body == null || body.city() == null ? "" : body.city().trim();
        if (address.length() < 5 || address.length() > 255) {
            throw new InvalidRequestException("VALIDATION_ERROR", "Adres 5 ile 255 karakter arasında olmalı.");
        }
        if (city.length() < 2 || city.length() > 100) {
            throw new InvalidRequestException("VALIDATION_ERROR", "İl 2 ile 100 karakter arasında olmalı.");
        }
        if (body.phone() != null && !body.phone().isBlank()) {
            String phone = body.phone().replaceAll("[\\s()\\-.]", "");
            if (!phone.matches("^\\+?[0-9]{10,15}$")) {
                throw new InvalidRequestException("VALIDATION_ERROR", "Cep telefonu geçerli değil.");
            }
            c.setPhone(phone);
        }
        c.setBillingAddress(address);
        c.setBillingCity(city);
        customers.save(c);
        return ResponseEntity.ok(ApiResponse.of(new BillingResponse(c.getPhone(), c.getBillingAddress(), c.getBillingCity())));
    }

    @GetMapping("/internal/customers/{userId}/buyer")
    @Transactional(readOnly = true)
    public ResponseEntity<ApiResponse<BuyerResponse>> buyer(@PathVariable UUID userId) {
        Customer c = customers.findById(userId).orElseThrow(() -> new ResourceNotFoundException("Customer", "id", userId));
        return ResponseEntity.ok(ApiResponse.of(new BuyerResponse(c.getId(), c.getFirstName(), c.getLastName(), c.getEmail(),
                c.getPhone(), c.getBillingAddress(), c.getBillingCity())));
    }
}
