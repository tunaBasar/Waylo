package com.waylo.carrentalservice.controller;

import com.waylo.carrentalservice.dto.ApiResponse;
import com.waylo.carrentalservice.service.RentalReturnService;
import com.waylo.carrentalservice.service.RentalReturnService.ReturnDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** DECISIONS-3112 1.5: the renter sees the current return record of the rental with its photos. */
@RestController
@RequestMapping("/api/rentals/{id}/return")
public class CustomerRentalReturnController {

    private final RentalReturnService returns;

    public CustomerRentalReturnController(RentalReturnService returns) { this.returns = returns; }

    @GetMapping
    public ApiResponse<ReturnDetail> detail(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID id) {
        return ApiResponse.of(returns.customerDetail(user, id));
    }

    @GetMapping("/photos/{photoId}")
    public ResponseEntity<byte[]> photo(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID id, @PathVariable UUID photoId) {
        return PartnerController.attachment(returns.photo(id, photoId, null, user, false));
    }
}
