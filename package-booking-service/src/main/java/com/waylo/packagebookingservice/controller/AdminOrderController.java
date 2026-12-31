package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.dto.AdminOrderResponse;
import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.service.AdminOrderService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/admin/orders")
public class AdminOrderController {

    private final AdminOrderService adminOrderService;
    private final com.waylo.packagebookingservice.service.FlightCarrierCancelService flightCarrierCancel;

    public AdminOrderController(AdminOrderService adminOrderService,
                                com.waylo.packagebookingservice.service.FlightCarrierCancelService flightCarrierCancel) {
        this.adminOrderService = adminOrderService;
        this.flightCarrierCancel = flightCarrierCancel;
    }

    public record AirlineCancelRequest(String flightNumber, String message) { }

    /**
     * FLIGHT-AGENT-CONTRACT.md 1.4 admin action "Havayolu iptal etti": full fare and service fee refund of the order's flight
     * items (flightNumber null = all). ADMIN only. Idempotent, so it also finishes an earlier failed refund.
     */
    @org.springframework.web.bind.annotation.PostMapping("/{id}/airline-cancel")
    public ResponseEntity<ApiResponse<Void>> airlineCancel(
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @org.springframework.web.bind.annotation.PathVariable java.util.UUID id,
            @org.springframework.web.bind.annotation.RequestBody(required = false) AirlineCancelRequest req) {
        if (!"ADMIN".equals(role)) {
            throw new com.waylo.packagebookingservice.exception.AccessDeniedException("Administrator role required");
        }
        String fn = req == null || req.flightNumber() == null || req.flightNumber().isBlank() ? null : req.flightNumber().trim();
        String msg = req == null || req.message() == null || req.message().isBlank()
                ? "Uçuşunuz havayolu tarafından iptal edildi. Bilet bedeli ve hizmet bedeli iade edildi." : req.message().trim();
        flightCarrierCancel.cancel(id, fn, msg);
        return ResponseEntity.ok(ApiResponse.of(null, "Flight items and service fee refunded"));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<AdminOrderResponse.Page>> list(
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam(required = false) OrderStatus status,
            @RequestParam(required = false) OrderItemVertical vertical,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) String customerIds,
            @RequestParam(required = false) String code,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok(ApiResponse.of(adminOrderService.list(role, status, vertical, from, to, customerIds, code, page, size)));
    }
}
