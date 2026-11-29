package com.waylo.hotelservice.controller;

import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.dto.CitySuggestion;
import com.waylo.hotelservice.dto.ErrorResponse;
import com.waylo.hotelservice.service.HotelCityService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Public city typeahead. The literal path wins over HotelController's /{id}. */
@RestController
@RequestMapping("/api/hotels/cities")
public class HotelCityController {

    private final HotelCityService cityService;

    public HotelCityController(HotelCityService cityService) {
        this.cityService = cityService;
    }

    @GetMapping
    public ResponseEntity<?> cities(@RequestParam(required = false) String q,
                                    @RequestParam(required = false) Integer limit,
                                    HttpServletRequest request) {
        if (q != null && q.trim().length() > HotelCityService.MAX_QUERY_LENGTH) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ErrorResponse(
                    HttpStatus.BAD_REQUEST.value(), "INVALID_QUERY",
                    "q must be at most " + HotelCityService.MAX_QUERY_LENGTH + " characters",
                    request.getRequestURI()));
        }
        List<CitySuggestion> data = cityService.suggest(q, limit);
        return ResponseEntity.ok(ApiResponse.of(data));
    }
}
