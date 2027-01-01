package com.waylo.carrentalservice.controller;

import com.waylo.carrentalservice.dto.ApiResponse;
import com.waylo.carrentalservice.service.RentalListService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.UUID;

/**
 * Partner "Kiralamalar", one page of one phase (hog 01.01.2027). GET /rentals stays the full list for its other callers
 * (StaffHome), now with the licences batched.
 */
@RestController
@RequestMapping("/api/partner/organizations/{orgId}")
public class PartnerRentalListController {

    private final RentalListService list;

    public PartnerRentalListController(RentalListService list) { this.list = list; }

    @GetMapping("/rentals/page")
    public ApiResponse<RentalListService.RentalPage> page(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                                          @RequestParam(required = false) String phase,
                                                          @RequestParam(required = false) String q,
                                                          @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day,
                                                          @RequestParam(defaultValue = "0") int page,
                                                          @RequestParam(defaultValue = "50") int size) {
        return ApiResponse.of(list.list(user, orgId, new RentalListService.Filter(RentalListService.phaseOf(phase), q, day, page, size)));
    }
}
