package com.waylo.hotelservice.controller;

import com.waylo.hotelservice.client.AuthAccessClient;
import com.waylo.hotelservice.client.OrgInfo;
import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.dto.HotelResponse;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.security.HotelAccessGuard;
import com.waylo.hotelservice.service.HotelService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * o3 (01.01.2027): one seller, two names. The hotel is what the guest books, the organization is the company that runs
 * it. Order screens, contract and document show both: "Kaleiçi Yat Limanı Pansiyon (işletmeci: Kuşkonmaz Konukevleri)".
 * Same visibility as GET /api/hotels/{id}. A failed organization lookup leaves operatorName null (the hotel name still shows).
 */
@RestController
@RequestMapping("/api/hotels")
public class HotelOperatorController {

    private static final Logger log = LoggerFactory.getLogger(HotelOperatorController.class);

    public record HotelOperator(UUID hotelId, String hotelName, String operatorName) { }

    private final HotelService hotelService;
    private final HotelAccessGuard accessGuard;
    private final AuthAccessClient auth;

    public HotelOperatorController(HotelService hotelService, HotelAccessGuard accessGuard, AuthAccessClient auth) {
        this.hotelService = hotelService;
        this.accessGuard = accessGuard;
        this.auth = auth;
    }

    @GetMapping("/{id}/operator")
    public ResponseEntity<ApiResponse<HotelOperator>> operator(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                              @RequestHeader(value = "X-User-Role", required = false) String role,
                                                              @PathVariable UUID id) {
        HotelResponse hotel = hotelService.getById(id);
        if (!hotelService.isPublic(id) && !accessGuard.canReadOrganization(userId, role, hotel.organizationId())) {
            throw new ResourceNotFoundException("Hotel", "id", id);
        }
        String operator = null;
        if (hotel.organizationId() != null) {
            try {
                OrgInfo info = auth.organization(hotel.organizationId());
                operator = info == null ? null : info.name();
            } catch (RuntimeException e) {
                log.warn("Operator name lookup failed for hotelId={}: {}", id, e.getMessage());
            }
        }
        return ResponseEntity.ok(ApiResponse.of(new HotelOperator(id, hotel.name(), operator)));
    }
}
