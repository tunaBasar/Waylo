package com.waylo.packagebookingservice.specialrequest;

import com.waylo.packagebookingservice.dto.ApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** SPECIAL-REQUESTS-CONTRACT.md 2 and 3. */
@RestController
public class SpecialRequestController {

    private final SpecialRequestService service;

    public SpecialRequestController(SpecialRequestService service) {
        this.service = service;
    }

    @PutMapping("/api/orders/{orderId}/items/{itemId}/special-request")
    public ResponseEntity<ApiResponse<SpecialRequestService.View>> write(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID orderId, @PathVariable UUID itemId,
            @RequestBody(required = false) SpecialRequestService.WriteRequest body) {
        return ResponseEntity.ok(ApiResponse.of(service.write(userId, orderId, itemId, body)));
    }

    @GetMapping("/api/orders/{orderId}/special-requests")
    public ResponseEntity<ApiResponse<List<SpecialRequestService.View>>> forCustomer(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orderId) {
        return ResponseEntity.ok(ApiResponse.of(service.forCustomer(userId, orderId)));
    }

    @GetMapping("/api/partner/organizations/{organizationId}/special-requests")
    public ResponseEntity<ApiResponse<List<SpecialRequestService.View>>> forPartner(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID organizationId,
            @RequestParam(defaultValue = "ALL") String status) {
        return ResponseEntity.ok(ApiResponse.of(service.forPartner(userId, organizationId, "OPEN".equalsIgnoreCase(status))));
    }

    @PostMapping("/api/partner/organizations/{organizationId}/special-requests/{orderItemId}/answer")
    public ResponseEntity<ApiResponse<SpecialRequestService.View>> answer(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID organizationId,
            @PathVariable UUID orderItemId, @RequestBody(required = false) SpecialRequestService.AnswerRequest body) {
        return ResponseEntity.ok(ApiResponse.of(service.answer(userId, organizationId, orderItemId, body)));
    }
}
