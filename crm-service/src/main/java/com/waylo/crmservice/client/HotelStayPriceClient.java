package com.waylo.crmservice.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * D130: hotel-service's cheapest total per public hotel for one stay and party (the rule of an availability offer), used
 * by hotel price alerts. One call per distinct stay, the job groups the alerts (batch per date range).
 */
@FeignClient(name = "hotel-service", contextId = "crmHotelStayPriceClient", path = "/internal/hotels")
public interface HotelStayPriceClient {

    @GetMapping("/stay-prices")
    Envelope<List<StayPrice>> stayPrices(@RequestParam("checkIn") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkIn,
                                         @RequestParam("checkOut") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkOut,
                                         @RequestParam("adults") int adults,
                                         @RequestParam("rooms") int rooms,
                                         @RequestParam(value = "childrenAges", required = false) List<Integer> childrenAges);

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Envelope<T>(boolean success, T data) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record StayPrice(UUID hotelId, String hotelName, String city, BigDecimal total, String currency) {}
}
