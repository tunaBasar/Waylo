package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

/**
 * D150 (HOTEL-EARNINGS-0150.md): payment-service only (service token, /internal/orders allow list). The hotel of a list of
 * order items, so payment can add up its own money rows per hotel. No money here: payment keeps the amounts.
 */
@RestController
public class InternalItemHotelsController {

    static final int MAX_IDS = 1000;

    private final OrderItemRepository itemRepository;

    public InternalItemHotelsController(OrderItemRepository itemRepository) {
        this.itemRepository = itemRepository;
    }

    public record ItemIdsRequest(List<UUID> itemIds) {}

    /** nights: room nights of a hotel item (nights x rooms), null for other verticals. */
    public record ItemHotel(UUID orderItemId, UUID supplierOrganizationId, UUID hotelId, String hotelName, Integer nights) {}

    @PostMapping("/internal/orders/item-hotels")
    @Transactional(readOnly = true)
    public ResponseEntity<ApiResponse<List<ItemHotel>>> itemHotels(@RequestBody ItemIdsRequest req) {
        List<UUID> ids = req == null || req.itemIds() == null ? List.of() : req.itemIds();
        if (ids.size() > MAX_IDS) throw new IllegalArgumentException("En fazla " + MAX_IDS + " kalem sorulabilir.");
        return ResponseEntity.ok(ApiResponse.of(itemRepository.findAllById(ids).stream().map(InternalItemHotelsController::of).toList()));
    }

    static ItemHotel of(OrderItem i) {
        Integer nights = null;
        if (i.getCheckIn() != null && i.getCheckOut() != null) {
            nights = (int) ChronoUnit.DAYS.between(i.getCheckIn(), i.getCheckOut()) * Math.max(1, i.getQuantity());
        }
        return new ItemHotel(i.getId(), i.getSupplierOrganizationId(), i.getHotelId(), hotelName(i.getDescription()), nights);
    }

    /** Same rule as the WRONG_HOTEL answer (D148): the first part of the item description. */
    static String hotelName(String description) {
        if (description == null) return null;
        int i = description.indexOf(" · ");
        return i > 0 ? description.substring(0, i).trim() : null;
    }
}
