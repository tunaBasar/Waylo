package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.dto.InvoiceDtos.InvoiceRequest;
import com.waylo.packagebookingservice.dto.InvoiceDtos.InvoiceResponse;
import com.waylo.packagebookingservice.dto.InvoiceDtos.ProfileResponse;
import com.waylo.packagebookingservice.service.OrderInvoiceService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 7.1 invoice data of an order. Customer: own orders, written while PENDING. Partner: through an
 * own item of a paid order (RESERVATION_READ). Internal: notification-service reads the snapshot for the order mail.
 */
@RestController
public class OrderInvoiceController {

    private final OrderInvoiceService service;

    public OrderInvoiceController(OrderInvoiceService service) {
        this.service = service;
    }

    @GetMapping("/api/orders/{id}/invoice")
    public ResponseEntity<ApiResponse<InvoiceResponse>> get(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                            @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.getOwn(userId, id)));
    }

    @PutMapping("/api/orders/{id}/invoice")
    public ResponseEntity<ApiResponse<InvoiceResponse>> put(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                            @PathVariable UUID id, @RequestBody InvoiceRequest body) {
        return ResponseEntity.ok(ApiResponse.of(service.putOwn(userId, id, body)));
    }

    /** data is null when nothing is saved. */
    @GetMapping("/api/orders/invoice-profile")
    public ResponseEntity<ApiResponse<ProfileResponse>> profile(@RequestHeader(value = "X-User-Id", required = false) UUID userId) {
        return ResponseEntity.ok(ApiResponse.of(service.profile(userId).orElse(null)));
    }

    /** "Şirket bilgilerim" (COMPANY-CUSTOMERS-CONTRACT 3.4): save or change the company data without an order. */
    @PutMapping("/api/orders/invoice-profile")
    public ResponseEntity<ApiResponse<ProfileResponse>> putProfile(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                  @RequestBody(required = false) com.waylo.packagebookingservice.dto.InvoiceDtos.ProfileRequest body) {
        return ResponseEntity.ok(ApiResponse.of(service.putProfile(userId, body)));
    }

    @DeleteMapping("/api/orders/invoice-profile")
    public ResponseEntity<Void> deleteProfile(@RequestHeader(value = "X-User-Id", required = false) UUID userId) {
        service.deleteProfile(userId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/partner/organizations/{organizationId}/order-items/{orderItemId}/invoice")
    public ResponseEntity<ApiResponse<InvoiceResponse>> partner(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                @PathVariable UUID organizationId, @PathVariable UUID orderItemId) {
        return ResponseEntity.ok(ApiResponse.of(service.forPartnerItem(userId, organizationId, orderItemId)));
    }

    @GetMapping("/internal/orders/{id}/invoice")
    public ResponseEntity<ApiResponse<InvoiceResponse>> internal(@PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.forService(id)));
    }
}
