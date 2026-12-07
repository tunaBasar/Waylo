package com.waylo.hotelservice.controller;

import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.dto.AreaResponse;
import com.waylo.hotelservice.dto.ErrorResponse;
import com.waylo.hotelservice.util.TouristTowns;
import com.waylo.hotelservice.util.TurkishProvinces;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Public province lookup for a city or tourist town. The literal path wins over HotelController's /{id}. */
@RestController
@RequestMapping("/api/hotels/area")
public class HotelAreaController {

    static final int MAX_CITY_LENGTH = 50;

    @GetMapping
    public ResponseEntity<?> area(@RequestParam(required = false) String city, HttpServletRequest request) {
        String trimmed = city == null ? "" : city.trim();
        if (trimmed.isEmpty()) {
            return error("CITY_REQUIRED", "city is required", request);
        }
        if (trimmed.length() > MAX_CITY_LENGTH) {
            return error("INVALID_QUERY", "city must be at most " + MAX_CITY_LENGTH + " characters", request);
        }
        String province = TurkishProvinces.canonical(trimmed);
        if (!TurkishProvinces.NAMES.contains(province)) {
            province = TouristTowns.provinceOfTown(trimmed);
        }
        return ResponseEntity.ok(ApiResponse.of(new AreaResponse(trimmed, province, TouristTowns.airportsOfTown(trimmed))));
    }

    private ResponseEntity<?> error(String code, String message, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ErrorResponse(
                HttpStatus.BAD_REQUEST.value(), code, message, request.getRequestURI()));
    }
}
