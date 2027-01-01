package com.waylo.packagebookingservice.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

import java.util.UUID;

/**
 * BUS-BOARDING-CONTRACT.md 2: after a BUS voucher redeem, like the car pickup (CarRentalPickupClient), one call per
 * booking. bus-service ticks a single passenger; several are left to the conductor's list.
 */
@FeignClient(name = "bus-service", contextId = "busBoardingClient", path = "/internal/bus-bookings",
        configuration = BusHoldFeignConfig.class)
public interface BusBoardingClient {

    @PostMapping("/{bookingId}/arrived")
    BusHoldClient.Envelope<ArrivedDto> arrived(@PathVariable("bookingId") UUID bookingId, @RequestBody ArrivedRequest request);

    /** y10-3: the plate of the bus of the booking's trip, read at display time. */
    @GetMapping("/{bookingId}/plate")
    BusHoldClient.Envelope<PlateDto> plate(@PathVariable("bookingId") UUID bookingId);

    record PlateDto(UUID bookingId, String plate) {}

    record ArrivedRequest(UUID userId) {}

    record ArrivedDto(UUID bookingId, UUID tripId, int passengers, int boarded) {}
}
