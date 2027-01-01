package com.waylo.packagebookingservice.client;

import com.waylo.packagebookingservice.dto.ApiResponse;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/** TRIP-BUDGET-CONTRACT (D141): the seat service's cheapest own flights per city there and back, priced for the party. */
@FeignClient(name = "flight-seat-inventory-service", contextId = "tripFlightClient", path = "/internal/flights")
public interface TripFlightClient {

    record Leg(String flightNumber, String airline, String cabin, String fromCode, String toCode, Instant departureTime,
               Instant arrivalTime, BigDecimal adultFare, BigDecimal childFare, BigDecimal groupTotal, int available,
               boolean arrivesLate) { }

    record CityFares(String city, Leg out, Leg back) { }

    @GetMapping("/cheapest")
    ApiResponse<List<CityFares>> cheapest(@RequestParam("city") String city, @RequestParam("outDate") String outDate,
                                          @RequestParam("backDate") String backDate, @RequestParam("adults") int adults,
                                          @RequestParam("children") int children);
}
