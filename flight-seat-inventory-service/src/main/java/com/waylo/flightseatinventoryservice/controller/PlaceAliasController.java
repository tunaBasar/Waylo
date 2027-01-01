package com.waylo.flightseatinventoryservice.controller;

import com.waylo.flightseatinventoryservice.dto.ApiResponse;
import com.waylo.flightseatinventoryservice.supplier.PlaceAliases;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Public alias lookup (SEARCH-DISCOVERY-CONTRACT.md 19) for the bus, hotel and planner place boxes: "Kapadokya" ->
 * Nevşehir, Kayseri with the reason. The flight box gets the same table through /api/flight-places.
 */
@RestController
@RequestMapping("/api/place-aliases")
public class PlaceAliasController {

    @GetMapping
    public ApiResponse<List<PlaceAliases.Hit>> search(@RequestParam(defaultValue = "") String q,
                                                      @RequestParam(required = false) String lang) {
        String query = q.trim();
        if (query.length() < 2 || query.length() > 50) return ApiResponse.of(List.of());
        return ApiResponse.of(PlaceAliases.hits(query, lang != null && lang.trim().toLowerCase(java.util.Locale.ROOT).startsWith("en")));
    }
}
