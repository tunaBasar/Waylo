package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.dto.ApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** D147: the guide's "Geldi" / "Gelmedi" list of one departure (TOUR_DESK). */
@RestController
public class TourAttendanceController {

    private static final String BASE = "/api/partner/organizations/{orgId}/tours/{id}/departures/{departureId}/attendance";

    public record MarkRequest(UUID holdId, Integer passengerIndex, String state) { }

    private final TourAttendanceService attendance;

    public TourAttendanceController(TourAttendanceService attendance) {
        this.attendance = attendance;
    }

    @GetMapping(BASE)
    public ResponseEntity<ApiResponse<TourAttendanceService.Sheet>> sheet(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID orgId, @PathVariable UUID id, @PathVariable UUID departureId) {
        return ResponseEntity.ok(ApiResponse.of(attendance.sheet(userId, orgId, id, departureId)));
    }

    @PutMapping(BASE)
    public ResponseEntity<ApiResponse<TourAttendanceService.Sheet>> mark(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID orgId, @PathVariable UUID id, @PathVariable UUID departureId, @RequestBody MarkRequest body) {
        if (body == null || body.holdId() == null || body.passengerIndex() == null) throw TourException.invalid("holdId", "holdId and passengerIndex are required");
        return ResponseEntity.ok(ApiResponse.of(attendance.mark(userId, orgId, id, departureId, body.holdId(), body.passengerIndex(), body.state())));
    }
}
