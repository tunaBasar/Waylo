package com.waylo.flightseatinventoryservice.controller;

import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.supplier.FlightPlacesService;
import com.waylo.flightseatinventoryservice.supplier.FlightPlacesService.Place;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Public place search for the flight form (DUFFEL-ADAPTER-CONTRACT.md 2.6). */
@RestController
@RequestMapping("/api/flight-places")
public class FlightPlacesController {

    private final FlightPlacesService places;

    public FlightPlacesController(FlightPlacesService places) { this.places = places; }

    @GetMapping
    public ApiResponse<List<Place>> search(@RequestParam(defaultValue = "") String q, @RequestParam(required = false) String lang) {
        return ApiResponse.of(places.search(q, lang));
    }
}
