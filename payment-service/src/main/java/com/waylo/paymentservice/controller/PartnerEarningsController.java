package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.dto.HotelEarningsResponse;
import com.waylo.paymentservice.dto.PartnerEarningsResponse;
import com.waylo.paymentservice.service.MonthEndService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import com.waylo.paymentservice.service.PartnerEarningsService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.UUID;

@RestController
@RequestMapping("/api/partner/organizations/{organizationId}/earnings")
public class PartnerEarningsController {

    private final PartnerEarningsService service;

    public PartnerEarningsController(PartnerEarningsService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<PartnerEarningsResponse>> earnings(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID organizationId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) UUID hotelId) {
        return ResponseEntity.ok(ApiResponse.of(service.earnings(userId, organizationId, from, to, hotelId)));
    }

    /** D150 "Otel otel" (HOTEL-EARNINGS-0150.md): month = YYYY-MM. */
    @GetMapping("/by-hotel")
    public ResponseEntity<ApiResponse<HotelEarningsResponse>> byHotel(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID organizationId, @RequestParam String month) {
        return ResponseEntity.ok(ApiResponse.of(service.byHotel(userId, organizationId, MonthEndService.month(month))));
    }

    @GetMapping("/by-hotel.csv")
    public ResponseEntity<byte[]> byHotelCsv(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID organizationId, @RequestParam String month) {
        HotelEarningsResponse r = service.byHotel(userId, organizationId, MonthEndService.month(month));
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"waylo-otel-otel-" + r.month() + ".csv\"")
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .body(PartnerEarningsService.csv(r).getBytes(StandardCharsets.UTF_8));
    }
}
