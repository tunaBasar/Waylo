package com.waylo.hotelservice.controller;

import com.waylo.hotelservice.discovery.StayPriceService;
import com.waylo.hotelservice.dto.ApiResponse;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/** D130: cheapest total per public hotel for one stay, for crm-service's hotel price alerts (X-Service-Token on /internal). */
@RestController
public class InternalStayPriceController {

    private final StayPriceService service;

    public InternalStayPriceController(StayPriceService service) {
        this.service = service;
    }

    @GetMapping("/internal/hotels/stay-prices")
    public ApiResponse<List<StayPriceService.StayPrice>> stayPrices(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkIn,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkOut,
            @RequestParam int adults, @RequestParam(defaultValue = "1") int rooms,
            @RequestParam(required = false) List<Integer> childrenAges) {
        return ApiResponse.of(service.prices(checkIn, checkOut, adults, rooms, childrenAges));
    }
}
