package com.waylo.hotelservice.ownsale;

import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.ownsale.OwnSaleDtos.OwnSaleRequest;
import com.waylo.hotelservice.ownsale.OwnSaleDtos.OwnSaleResponse;
import com.waylo.hotelservice.security.HotelAccessGuard;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/hotels/{hotelId}/own-sales")
public class OwnSaleController {

    private final OwnSaleService service;
    private final HotelAccessGuard accessGuard;

    public OwnSaleController(OwnSaleService service, HotelAccessGuard accessGuard) {
        this.service = service;
        this.accessGuard = accessGuard;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<OwnSaleResponse>>> list(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID hotelId,
            @RequestParam("from") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam("to") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        // the reception (HOTEL_STAFF) reads them next to the Waylo orders and adds phone bookings; taking back stays ROOM_MANAGE
        accessGuard.requireReservationRead(userId, hotelId);
        return ResponseEntity.ok(ApiResponse.of(service.list(hotelId, from, to)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<OwnSaleResponse>> create(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID hotelId,
            @Valid @RequestBody OwnSaleRequest request) {
        // D133 / y6: the reception answers the phone, so every hotel role of the hotel writes the booking
        // (RESERVATION_REDEEM); the calendar, prices, closing days and taking a sale back stay ROOM_MANAGE
        accessGuard.requireOwnSale(userId, hotelId); // ORG-SUSPEND: no new sale
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.create(hotelId, userId, request)));
    }

    /** D133: guest details (name, phone, persons, note, source); the reception (RESERVATION_REDEEM) may correct them too. */
    @org.springframework.web.bind.annotation.PutMapping("/{saleId}")
    public ResponseEntity<ApiResponse<OwnSaleResponse>> update(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID hotelId,
            @PathVariable UUID saleId,
            @Valid @RequestBody com.waylo.hotelservice.ownsale.OwnSaleDtos.OwnSaleUpdateRequest request) {
        accessGuard.requireReservationRedeem(userId, hotelId);
        return ResponseEntity.ok(ApiResponse.of(service.update(hotelId, saleId, request)));
    }

    @PostMapping("/{saleId}/cancel")
    public ResponseEntity<ApiResponse<OwnSaleResponse>> cancel(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID hotelId,
            @PathVariable UUID saleId) {
        accessGuard.requireRoomManage(userId, hotelId);
        return ResponseEntity.ok(ApiResponse.of(service.cancel(hotelId, userId, saleId)));
    }
}
