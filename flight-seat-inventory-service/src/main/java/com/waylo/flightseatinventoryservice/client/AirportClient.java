package com.waylo.flightseatinventoryservice.client;

import com.waylo.flightseatinventoryservice.dto.AirportSummary;
import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

/** Airports of flight-service (time zone for the fare calendar day boundaries). */
@FeignClient(name = "flight-service", contextId = "flightServiceAirports", path = "/api/airports")
public interface AirportClient {

    @GetMapping("/iata/{iataCode}")
    ApiResponse<AirportSummary> getByIata(@PathVariable("iataCode") String iataCode);
}
