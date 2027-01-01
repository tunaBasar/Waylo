package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.service.BusPlateService;
import com.waylo.packagebookingservice.service.BusPlateService.BusPlate;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** y10-3: the plate of the bus of the customer's bus items, from 24 hours before the departure. */
@RestController
public class BusPlateController {

    private final BusPlateService plates;

    public BusPlateController(BusPlateService plates) { this.plates = plates; }

    @GetMapping("/api/orders/{orderId}/bus-plates")
    public ResponseEntity<ApiResponse<List<BusPlate>>> customer(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                                @PathVariable UUID orderId) {
        return ResponseEntity.ok(ApiResponse.of(plates.forCustomer(userId, orderId)));
    }
}
