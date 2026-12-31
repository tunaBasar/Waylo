package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.dto.CancelQuoteResponse;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.service.DuffelItemCancelService;
import com.waylo.packagebookingservice.service.OrderService;
import jakarta.validation.constraints.Size;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * Customer cancel of one order item, owner only. DUFFEL flight items: two steps with a quote (DUFFEL-ADAPTER-CONTRACT.md 3.5).
 * HOTEL, CAR and BUS items: the quote is the escrow preview and the cancel happens at once (ITEM-CANCEL-CONTRACT.md, D105).
 */
@RestController
@RequestMapping("/api/orders/{orderId}/items/{itemId}")
public class OrderItemCancelController {

    /** quoteId is required only for DUFFEL items (checked by the DUFFEL service); the body itself is optional. */
    public record CancelRequest(@Size(max = 80) String quoteId) {}

    private final DuffelItemCancelService duffel;
    private final OrderService orderService;
    private final OrderItemRepository itemRepository;

    public OrderItemCancelController(DuffelItemCancelService duffel, OrderService orderService, OrderItemRepository itemRepository) {
        this.duffel = duffel;
        this.orderService = orderService;
        this.itemRepository = itemRepository;
    }

    @GetMapping("/cancel-quote")
    public ResponseEntity<ApiResponse<CancelQuoteResponse>> quote(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                  @PathVariable UUID orderId, @PathVariable UUID itemId) {
        if (internalItem(orderId, itemId)) return ResponseEntity.ok(ApiResponse.of(orderService.itemCancelQuote(userId, orderId, itemId)));
        return ResponseEntity.ok(ApiResponse.of(duffel.quote(userId, orderId, itemId)));
    }

    @PostMapping("/cancel")
    public ResponseEntity<ApiResponse<CancelQuoteResponse>> cancel(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                   @PathVariable UUID orderId, @PathVariable UUID itemId,
                                                                   @RequestBody(required = false) @jakarta.validation.Valid CancelRequest r) {
        if (internalItem(orderId, itemId)) {
            return ResponseEntity.ok(ApiResponse.of(orderService.itemCancel(userId, orderId, itemId), "Kalem iptal edildi"));
        }
        String quoteId = r == null ? null : r.quoteId();
        if (quoteId == null || quoteId.isBlank()) {
            throw new com.waylo.packagebookingservice.exception.SplitException(400, "VALIDATION_ERROR", "quoteId: must not be blank");
        }
        return ResponseEntity.ok(ApiResponse.of(duffel.cancel(userId, orderId, itemId, quoteId), "Bilet iptal edildi"));
    }

    private boolean internalItem(UUID orderId, UUID itemId) {
        return itemRepository.findById(itemId).filter(i -> orderId.equals(i.getOrderId()))
                .map(i -> i.getVertical() == OrderItemVertical.HOTEL || i.getVertical() == OrderItemVertical.CAR
                        || i.getVertical() == OrderItemVertical.BUS || i.getVertical() == OrderItemVertical.TOUR)
                .orElse(false);
    }
}
