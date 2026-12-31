package com.waylo.hotelservice.discovery;

import com.waylo.hotelservice.amenity.AmenityMatch;
import com.waylo.hotelservice.amenity.AmenityService;
import com.waylo.hotelservice.discovery.DiscoveryDtos.CalendarDay;
import com.waylo.hotelservice.discovery.DiscoveryDtos.DiscoveryPage;
import com.waylo.hotelservice.discovery.DiscoveryDtos.HotelDiscoveryItem;
import com.waylo.hotelservice.dto.ApiResponse;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Public guided-planner endpoints: city discovery and per-hotel night calendar. */
@RestController
@RequestMapping("/api/hotels")
public class HotelDiscoveryController {

    private final HotelDiscoveryService discoveryService;
    private final AmenityService amenityService;

    public HotelDiscoveryController(HotelDiscoveryService discoveryService, AmenityService amenityService) {
        this.discoveryService = discoveryService;
        this.amenityService = amenityService;
    }

    /** Hotels of a city with at least one bookable night in [from, from + days); total in X-Total-Count. */
    @GetMapping("/discover")
    public ResponseEntity<ApiResponse<List<HotelDiscoveryItem>>> discover(
            @RequestParam(required = false) String city,
            @RequestParam(required = false) Integer adults,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) Integer days,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size,
            @RequestParam(required = false) String sort,
            @RequestParam(required = false) Integer minStars,
            @RequestParam(required = false) String maxPrice,
            @RequestParam(required = false) List<Integer> childrenAges,
            @RequestParam(required = false) Integer rooms,
            @RequestParam(required = false) List<String> amenities) {
        AmenityMatch match = amenityService.match(amenities);
        DiscoveryPage result = match == null
                ? discoveryService.discover(city, adults, from, days, page, size, sort, minStars, maxPrice, childrenAges, rooms)
                : discoveryService.discover(city, adults, from, days, page, size, sort, minStars, maxPrice, childrenAges, rooms, match);
        return ResponseEntity.ok()
                .header("X-Total-Count", String.valueOf(result.total()))
                .body(ApiResponse.of(result.items()));
    }

    /** One entry per night: bookable as a 1-night stay and its lowest total. */
    @GetMapping("/{id}/calendar")
    public ResponseEntity<ApiResponse<List<CalendarDay>>> calendar(
            @PathVariable UUID id,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) Integer days,
            @RequestParam(required = false) Integer adults,
            @RequestParam(required = false) Integer rooms,
            @RequestParam(required = false) List<Integer> childrenAges) {
        return ResponseEntity.ok(ApiResponse.of(
                discoveryService.calendar(id, from, days, adults, rooms, childrenAges)));
    }
}
