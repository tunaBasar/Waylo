package com.waylo.flightseatinventoryservice.client;

import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.dto.FlightInfo;
import com.waylo.flightseatinventoryservice.dto.FlightSummary;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;

import java.util.List;

@FeignClient(name = "flight-service", path = "/api/flights")
public interface FlightClient {

    @GetMapping("/number/{flightNumber}")
    ApiResponse<FlightInfo> getByFlightNumber(@PathVariable("flightNumber") String flightNumber);

    @GetMapping("/number/{flightNumber}")
    ApiResponse<FlightSummary> getSummary(@PathVariable("flightNumber") String flightNumber);

    @GetMapping("/search")
    ApiResponse<List<FlightSummary>> search(@RequestParam("from") String from, @RequestParam("to") String to,
                                            @RequestParam("date") String date);

    /** Window search: departures in [departureFrom, departureTo) (ISO instants, at most 31 days). */
    @GetMapping("/search")
    ApiResponse<List<FlightSummary>> searchWindow(@RequestParam("from") String from, @RequestParam("to") String to,
                                                  @RequestParam("departureFrom") String departureFrom,
                                                  @RequestParam("departureTo") String departureTo);

    /** D141: own flights leaving one city on outDate and coming back on backDate, two queries in flight-service. */
    @GetMapping("/city-connections")
    ApiResponse<com.waylo.flightseatinventoryservice.dto.CityConnections> cityConnections(@RequestParam("city") String city,
                                                                                         @RequestParam("outDate") String outDate,
                                                                                         @RequestParam("backDate") String backDate);
}
