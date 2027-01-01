package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.service.DateChangeService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/** CHANGE-DATE-CONTRACT (D138): options before the start, link of the new order, open changes, complete and keep. */
@RestController
public class DateChangeController {

    private final DateChangeService service;

    public DateChangeController(DateChangeService service) {
        this.service = service;
    }

    public record StartRequest(UUID newOrderId) {}

    public record CompleteRequest(BigDecimal seenRefund) {}

    @GetMapping("/api/orders/{orderId}/items/{itemId}/date-change")
    public ResponseEntity<ApiResponse<DateChangeService.Options>> options(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                        @PathVariable UUID orderId, @PathVariable UUID itemId) {
        return ResponseEntity.ok(ApiResponse.of(service.options(userId, orderId, itemId)));
    }

    @PostMapping("/api/orders/{orderId}/items/{itemId}/date-change")
    public ResponseEntity<ApiResponse<DateChangeService.ChangeView>> start(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                         @PathVariable UUID orderId, @PathVariable UUID itemId,
                                                                         @RequestBody(required = false) StartRequest body) {
        return ResponseEntity.ok(ApiResponse.of(service.start(userId, orderId, itemId, body == null ? null : body.newOrderId())));
    }

    @GetMapping("/api/orders/date-changes")
    public ResponseEntity<ApiResponse<List<DateChangeService.ChangeView>>> open(@RequestHeader(value = "X-User-Id", required = false) UUID userId) {
        return ResponseEntity.ok(ApiResponse.of(service.open(userId)));
    }

    @PostMapping("/api/orders/date-changes/{id}/complete")
    public ResponseEntity<ApiResponse<DateChangeService.ChangeView>> complete(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                            @PathVariable UUID id, @RequestBody(required = false) CompleteRequest body) {
        return ResponseEntity.ok(ApiResponse.of(service.complete(userId, id, body == null ? null : body.seenRefund())));
    }

    @PostMapping("/api/orders/date-changes/{id}/keep")
    public ResponseEntity<ApiResponse<DateChangeService.ChangeView>> keep(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                        @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.keep(userId, id)));
    }
}
