package com.waylo.carrentalservice.controller;

import com.waylo.carrentalservice.dto.ApiResponse;
import com.waylo.carrentalservice.dto.SeasonDtos.*;
import com.waylo.carrentalservice.service.SeasonService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** D125 CAR-SEASON-PRICES-CONTRACT 3: season prices of the rates, same path style and permission as the rates. */
@RestController
@RequestMapping("/api/partner/organizations/{orgId}/rates")
public class PartnerRateSeasonController {

    private final SeasonService seasons;

    public PartnerRateSeasonController(SeasonService seasons) {
        this.seasons = seasons;
    }

    @GetMapping("/seasons")
    public ApiResponse<List<SeasonResponse>> all(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId) {
        return ApiResponse.of(seasons.listAll(user, orgId));
    }

    @PostMapping("/seasons/bulk")
    public ApiResponse<BulkSeasonResponse> bulk(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                                @Valid @RequestBody BulkSeasonRequest req) {
        return ApiResponse.of(seasons.bulk(user, orgId, req));
    }

    @GetMapping("/{rateId}/seasons")
    public ApiResponse<List<SeasonResponse>> list(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                                  @PathVariable UUID rateId) {
        return ApiResponse.of(seasons.list(user, orgId, rateId));
    }

    @PostMapping("/{rateId}/seasons")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<SeasonResponse> create(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                              @PathVariable UUID rateId, @Valid @RequestBody SeasonRequest req) {
        return ApiResponse.of(seasons.create(user, orgId, rateId, req));
    }

    @PutMapping("/{rateId}/seasons/{seasonId}")
    public ApiResponse<SeasonResponse> update(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                              @PathVariable UUID rateId, @PathVariable UUID seasonId,
                                              @Valid @RequestBody SeasonRequest req) {
        return ApiResponse.of(seasons.update(user, orgId, rateId, seasonId, req));
    }

    @DeleteMapping("/{rateId}/seasons/{seasonId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId, @PathVariable UUID rateId,
                       @PathVariable UUID seasonId) {
        seasons.delete(user, orgId, rateId, seasonId);
    }
}
