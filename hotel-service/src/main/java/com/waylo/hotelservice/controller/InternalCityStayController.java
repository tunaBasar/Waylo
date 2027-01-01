package com.waylo.hotelservice.controller;

import com.waylo.hotelservice.discovery.CityStayService;
import com.waylo.hotelservice.dto.ApiResponse;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * TRIP-BUDGET-CONTRACT (D141): cheapest stay per city for exact dates, for package-booking-service's trip ideas
 * (X-Service-Token enforced by service-auth-common ServiceAuthFilter on /internal).
 */
@RestController
public class InternalCityStayController {

    private final CityStayService service;

    public InternalCityStayController(CityStayService service) {
        this.service = service;
    }

    @GetMapping("/internal/hotels/cheapest-stays")
    public ApiResponse<List<CityStayService.CityStay>> cheapestStays(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkIn,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkOut,
            @RequestParam(required = false) Integer adults,
            @RequestParam(required = false) List<Integer> childrenAges) {
        return ApiResponse.of(service.cheapestStays(checkIn, checkOut, adults, childrenAges));
    }
}
