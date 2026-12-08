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

    /** Name/city/IATA search of our airports (DUFFEL-ADAPTER-CONTRACT.md 2.6). */
    @GetMapping("/search")
    ApiResponse<java.util.List<AirportDetail>> search(@org.springframework.web.bind.annotation.RequestParam("q") String q,
                                                       @org.springframework.web.bind.annotation.RequestParam("limit") int limit);

    /** Subset of flight-service AirportResponse used by the place search. */
    record AirportDetail(String iataCode, String name, String city, String country) {}
}
