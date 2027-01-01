package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.service.CarReturnStatusService;
import com.waylo.packagebookingservice.service.CarReturnStatusService.CarMoney;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** DECISIONS-3112 1.4, 1.5, 1.7: money state of picked up car items ("Araç dönünce açılır", "Para açılıyor"). */
@RestController
public class CarReturnStatusController {

    private final CarReturnStatusService status;

    public CarReturnStatusController(CarReturnStatusService status) { this.status = status; }

    @GetMapping("/api/partner/organizations/{organizationId}/car-money")
    public ResponseEntity<ApiResponse<List<CarMoney>>> supplier(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                @PathVariable UUID organizationId) {
        return ResponseEntity.ok(ApiResponse.of(status.forSupplier(userId, organizationId)));
    }

    @GetMapping("/api/orders/{orderId}/car-returns")
    public ResponseEntity<ApiResponse<List<CarMoney>>> customer(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                @PathVariable UUID orderId) {
        return ResponseEntity.ok(ApiResponse.of(status.forCustomer(userId, orderId)));
    }

    @GetMapping("/api/admin/orders/{orderId}/car-returns")
    public ResponseEntity<ApiResponse<List<CarMoney>>> admin(@RequestHeader(value = "X-User-Role", required = false) String role,
                                                             @PathVariable UUID orderId) {
        if (!"ADMIN".equals(role)) {
            throw new com.waylo.packagebookingservice.exception.AccessDeniedException("Administrator role required");
        }
        return ResponseEntity.ok(ApiResponse.of(status.forAdmin(orderId)));
    }
}
