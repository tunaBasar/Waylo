package com.waylo.packagebookingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

import java.time.Instant;
import java.util.UUID;

/**
 * DECISIONS-3112 1.1: car-rental-service marks a rental picked up at the QR scan (idempotent). A refusal comes back as
 * CarRejectedException with the car service's code (CarHoldFeignConfig), the scan then rolls back.
 */
@FeignClient(name = "car-rental-service", contextId = "carRentalPickupClient", path = "/internal/rentals",
        configuration = CarHoldFeignConfig.class)
public interface CarRentalPickupClient {

    @PostMapping("/{rentalId}/pickup")
    CarHoldClient.Envelope<PickupDto> pickup(@PathVariable("rentalId") UUID rentalId, @RequestBody PickupRequest request);

    /** s2-3: read only handover state (car-rental-service is the source of the pickup and the return record). */
    @GetMapping("/{rentalId}/state")
    CarHoldClient.Envelope<RentalStateDto> state(@PathVariable("rentalId") UUID rentalId);

    record RentalStateDto(UUID rentalId, String status, Instant pickedUpAt, Instant returnedAt) {}

    record PickupRequest(Integer odometer, Integer fuel) {}

    record PickupDto(UUID rentalId, Instant pickedUpAt, Integer pickupOdometer, Integer pickupFuel, boolean alreadyPickedUp) {}
}
