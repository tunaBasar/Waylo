package com.waylo.flightseatinventoryservice.controller;

import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.supplier.CityFareService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/** TRIP-BUDGET-CONTRACT (D141): cheapest own flights per city there and back, for package-booking's trip ideas. */
@RestController
public class InternalCityFareController {

    private final CityFareService service;

    public InternalCityFareController(CityFareService service) {
        this.service = service;
    }

    @GetMapping("/internal/flights/cheapest")
    public ApiResponse<List<CityFareService.CityFares>> cheapest(@RequestParam String city,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate outDate,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate backDate,
            @RequestParam(defaultValue = "1") int adults, @RequestParam(defaultValue = "0") int children) {
        return ApiResponse.of(service.cheapest(city, outDate, backDate, adults, children));
    }
}
