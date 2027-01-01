package com.waylo.hotelservice.report;

import com.waylo.hotelservice.domain.Hotel;
import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.exception.AccessDeniedException;
import com.waylo.hotelservice.exception.AuthenticationRequiredException;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.report.ReportDtos.MonthReport;
import com.waylo.hotelservice.repository.HotelRepository;
import com.waylo.hotelservice.security.HotelAccessGuard;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Monthly report of one hotel (hotelId) or of every hotel of the organization the caller may manage (chain). */
@RestController
@RequestMapping("/api/partner/organizations/{orgId}/hotel-reports")
public class ReportController {

    private final ReportService service;
    private final OutlookService outlook;
    private final HotelRepository hotels;
    private final HotelAccessGuard guard;

    public ReportController(ReportService service, OutlookService outlook, HotelRepository hotels, HotelAccessGuard guard) {
        this.service = service;
        this.outlook = outlook;
        this.hotels = hotels;
        this.guard = guard;
    }

    /**
     * D137: the coming 1-90 days per hotel (chain view: occupancy and sales; start page: nights not for sale), for the
     * hotels the caller may manage (ROOM_MANAGE per hotel, so a manager sees only his hotel, D148). Istanbul today.
     */
    @GetMapping("/outlook")
    public ResponseEntity<ApiResponse<OutlookService.Outlook>> outlook(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId,
            @RequestParam(value = "days", defaultValue = "30") int days, @RequestParam(value = "hotelId", required = false) UUID hotelId) {
        if (days < 1 || days > 90) throw new IllegalArgumentException("days must be 1 to 90");
        java.util.Map<UUID, String> names = new java.util.HashMap<>();
        for (UUID id : scope(userId, orgId, hotelId)) names.put(id, hotels.findById(id).map(Hotel::getName).orElse("Otel"));
        java.time.LocalDate today = java.time.LocalDate.now(java.time.ZoneId.of("Europe/Istanbul"));
        return ResponseEntity.ok(ApiResponse.of(outlook.outlook(OutlookService.ordered(names), today, days)));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<MonthReport>> report(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId,
            @RequestParam("month") String month, @RequestParam(value = "hotelId", required = false) UUID hotelId) {
        YearMonth ym = parse(month);
        return ResponseEntity.ok(ApiResponse.of(service.month(scope(userId, orgId, hotelId), ym)));
    }

    @GetMapping("/csv")
    public ResponseEntity<byte[]> csv(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId,
            @RequestParam("month") String month, @RequestParam(value = "hotelId", required = false) UUID hotelId) {
        YearMonth ym = parse(month);
        List<UUID> ids = scope(userId, orgId, hotelId);
        String label = hotelId == null ? "Zincir (" + ids.size() + " otel)"
                : hotels.findById(hotelId).map(Hotel::getName).orElse("Otel");
        byte[] body = ReportCsv.of(label, service.month(ids, ym)).getBytes(StandardCharsets.UTF_8);
        String file = "waylo-rapor-" + ym + (hotelId == null ? "-zincir" : "") + ".csv";
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + file + "\"")
                .body(body);
    }

    private List<UUID> scope(UUID userId, UUID orgId, UUID hotelId) {
        if (userId == null) {
            throw new AuthenticationRequiredException("Authentication required");
        }
        if (hotelId != null) {
            Hotel h = hotels.findById(hotelId).filter(x -> orgId.equals(x.getOrganizationId()))
                    .orElseThrow(() -> new ResourceNotFoundException("Hotel", "id", hotelId));
            guard.requireRoomManage(userId, h.getId());
            return List.of(h.getId());
        }
        List<UUID> allowed = new ArrayList<>();
        for (Hotel h : hotels.findByOrganizationId(orgId)) {
            try {
                guard.requireRoomManage(userId, h.getId());
                allowed.add(h.getId());
            } catch (AccessDeniedException e) {
                // a chain report covers only the hotels the caller may manage
            }
        }
        if (allowed.isEmpty()) {
            throw new AccessDeniedException("Not allowed to perform this action");
        }
        return allowed;
    }

    private static YearMonth parse(String month) {
        try {
            YearMonth ym = YearMonth.parse(month);
            if (ym.getYear() < 2000 || ym.getYear() > 2100) {
                throw new IllegalArgumentException("month out of range");
            }
            return ym;
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("month must be YYYY-MM");
        }
    }
}
