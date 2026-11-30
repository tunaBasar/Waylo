package com.waylo.crmservice.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** flight-seat-inventory-service public fare calendar (SEARCH-DISCOVERY-CONTRACT.md section 10), used by price alerts. */
@FeignClient(name = "flight-seat-inventory-service", contextId = "crmFlightFareClient", path = "/api/flight-offers")
public interface FlightFareClient {

    @GetMapping("/calendar")
    Envelope<List<FareDay>> calendar(@RequestParam("from") String from,
                                     @RequestParam("to") String to,
                                     @RequestParam("start") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
                                     @RequestParam("days") int days,
                                     @RequestParam("adults") int adults);

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Envelope<T>(boolean success, T data) {}

    /** minPrice is per passenger; null (with currency null) when nothing is on sale that day. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    record FareDay(LocalDate date, BigDecimal minPrice, String currency) {}
}
