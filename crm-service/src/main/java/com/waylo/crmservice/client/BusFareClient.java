package com.waylo.crmservice.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** bus-service public fare calendar (BusFareDay), used by price alerts. */
@FeignClient(name = "bus-service", contextId = "crmBusFareClient", path = "/api/bus-trips")
public interface BusFareClient {

    @GetMapping("/calendar")
    Envelope<List<FareDay>> calendar(@RequestParam("fromCity") String fromCity,
                                     @RequestParam("toCity") String toCity,
                                     @RequestParam("start") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
                                     @RequestParam("days") int days);

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Envelope<T>(boolean success, T data) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record FareDay(LocalDate date, BigDecimal minPrice, String currency) {}
}
