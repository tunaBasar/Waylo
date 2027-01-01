package com.waylo.packagebookingservice.client;

import com.waylo.packagebookingservice.dto.ApiResponse;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/** TRIP-BUDGET-CONTRACT (D141): bus-service's cheapest own trips from one city to every city and back. */
@FeignClient(name = "bus-service", contextId = "tripBusClient", path = "/internal/bus-trips")
public interface TripBusClient {

    record Leg(UUID tripId, int fromSeq, int toSeq, String companyName, LocalDateTime departureAt, LocalDateTime arrivalAt,
               BigDecimal price, String currency, int availableSeats, boolean arrivesLate) { }

    record CityTrips(String city, Leg out, Leg back) { }

    @GetMapping("/cheapest")
    ApiResponse<List<CityTrips>> cheapest(@RequestParam("fromCity") String fromCity, @RequestParam("outDate") String outDate,
                                          @RequestParam("backDate") String backDate, @RequestParam("seats") int seats);
}
