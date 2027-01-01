package com.waylo.packagebookingservice.tripideas;

import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.dto.ErrorResponse;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** TRIP-BUDGET-CONTRACT (D141) section 3: public GET /api/trip-ideas (no login; the gateway limits the rate). */
@RestController
public class TripIdeaController {

    private final TripIdeaService service;

    public TripIdeaController(TripIdeaService service) {
        this.service = service;
    }

    @GetMapping("/api/trip-ideas")
    public ApiResponse<TripIdeas.Answer> ideas(@RequestParam String origin,
                                               @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkIn,
                                               @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkOut,
                                               @RequestParam(defaultValue = "1") int adults,
                                               @RequestParam(required = false) List<Integer> childrenAges,
                                               @RequestParam(required = false) BigDecimal budget) {
        return ApiResponse.of(service.ideas(origin, checkIn, checkOut, adults, childrenAges, budget));
    }

    @ExceptionHandler(TripIdeaException.class)
    public ResponseEntity<ErrorResponse> refused(TripIdeaException e, HttpServletRequest request) {
        return ResponseEntity.status(e.status()).body(new ErrorResponse(e.status(), e.code(), e.getMessage(), request.getRequestURI()));
    }
}
