package com.waylo.packagebookingservice.arrivals;

import com.waylo.packagebookingservice.dto.ApiResponse;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.UUID;

@RestController
public class HotelArrivalController {

    private final HotelArrivalService service;

    public HotelArrivalController(HotelArrivalService service) {
        this.service = service;
    }

    /** D133: ?hotelId&day=YYYY-MM-DD&kind=ARRIVING|DEPARTING|IN_HOUSE&q=&page&size. */
    @GetMapping("/api/partner/organizations/{organizationId}/hotel-arrivals")
    public ResponseEntity<ApiResponse<HotelArrivalService.ArrivalPage>> list(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID organizationId,
            @RequestParam UUID hotelId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day,
            @RequestParam String kind,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        return ResponseEntity.ok(ApiResponse.of(service.list(userId, organizationId, hotelId, kind, day, q, page, size)));
    }
}
