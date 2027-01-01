package com.waylo.hotelservice.quickroom;

import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.quickroom.QuickRoomDtos.QuickRoomRequest;
import com.waylo.hotelservice.quickroom.QuickRoomDtos.QuickRoomResponse;
import com.waylo.hotelservice.security.HotelAccessGuard;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** D137 "Oda ekle": ROOM_MANAGE, the same right as room types, price plans, the calendar and prices. */
@RestController
public class QuickRoomController {

    private final QuickRoomService service;
    private final HotelAccessGuard accessGuard;

    public QuickRoomController(QuickRoomService service, HotelAccessGuard accessGuard) {
        this.service = service;
        this.accessGuard = accessGuard;
    }

    @PostMapping("/api/hotels/{hotelId}/quick-room")
    public ResponseEntity<ApiResponse<QuickRoomResponse>> create(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID hotelId,
            @Valid @RequestBody QuickRoomRequest request) {
        accessGuard.requireRoomManage(userId, hotelId);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.create(hotelId, userId, request)));
    }
}
