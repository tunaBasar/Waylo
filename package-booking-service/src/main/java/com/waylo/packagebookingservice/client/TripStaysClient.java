package com.waylo.packagebookingservice.client;

import com.waylo.packagebookingservice.dto.ApiResponse;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/** TRIP-BUDGET-CONTRACT (D141): hotel-service's cheapest stay per city for exact dates and a party. */
@FeignClient(name = "hotel-service", contextId = "tripStaysClient", path = "/internal/hotels")
public interface TripStaysClient {

    record Money(BigDecimal amount, String currency) { }

    record CityStay(String city, UUID hotelId, String hotelName, Integer starRating, int nights, Money total) { }

    @GetMapping("/cheapest-stays")
    ApiResponse<List<CityStay>> cheapestStays(@RequestParam("checkIn") String checkIn, @RequestParam("checkOut") String checkOut,
                                              @RequestParam("adults") int adults,
                                              @RequestParam(value = "childrenAges", required = false) List<Integer> childrenAges);
}
