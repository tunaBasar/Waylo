package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.dto.CancelQuoteResponse;
import com.waylo.packagebookingservice.service.DuffelItemCancelService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** Two-step cancel of a ticketed DUFFEL flight item, owner only (DUFFEL-ADAPTER-CONTRACT.md 3.5). */
@RestController
@RequestMapping("/api/orders/{orderId}/items/{itemId}")
public class OrderItemCancelController {

    public record CancelRequest(@NotBlank @Size(max = 80) String quoteId) {}

    private final DuffelItemCancelService service;

    public OrderItemCancelController(DuffelItemCancelService service) { this.service = service; }

    @GetMapping("/cancel-quote")
    public ResponseEntity<ApiResponse<CancelQuoteResponse>> quote(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                  @PathVariable UUID orderId, @PathVariable UUID itemId) {
        return ResponseEntity.ok(ApiResponse.of(service.quote(userId, orderId, itemId)));
    }

    @PostMapping("/cancel")
    public ResponseEntity<ApiResponse<CancelQuoteResponse>> cancel(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                   @PathVariable UUID orderId, @PathVariable UUID itemId,
                                                                   @Valid @RequestBody CancelRequest r) {
        return ResponseEntity.ok(ApiResponse.of(service.cancel(userId, orderId, itemId, r.quoteId()), "Bilet iptal edildi"));
    }
}
