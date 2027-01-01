package com.waylo.busservice.controller;

import com.waylo.busservice.dto.ApiResponse;
import com.waylo.busservice.dto.BusDtos;
import com.waylo.busservice.service.OfferService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/** TRIP-BUDGET-CONTRACT (D141): cheapest own trips from one city to every city and back, for package-booking's trip ideas. */
@RestController
public class InternalBusCheapestController {

    private final OfferService offers;

    public InternalBusCheapestController(OfferService offers) {
        this.offers = offers;
    }

    @GetMapping("/internal/bus-trips/cheapest")
    public ApiResponse<List<BusDtos.CityTrips>> cheapest(@RequestParam String fromCity,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate outDate,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate backDate,
            @RequestParam(defaultValue = "1") int seats) {
        return ApiResponse.of(offers.cheapestFrom(fromCity, outDate, backDate, seats));
    }
}
