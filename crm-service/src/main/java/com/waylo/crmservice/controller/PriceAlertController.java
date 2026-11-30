package com.waylo.crmservice.controller;

import com.waylo.crmservice.dto.ApiResponse;
import com.waylo.crmservice.dto.PriceAlertDtos.CreateResult;
import com.waylo.crmservice.dto.PriceAlertDtos.PriceAlertRequest;
import com.waylo.crmservice.dto.PriceAlertDtos.PriceAlertResponse;
import com.waylo.crmservice.service.PriceAlertService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** Price alerts (SEARCH-DISCOVERY-CONTRACT.md section 18). Identity comes from the gateway (X-User-Id), own data only. */
@RestController
public class PriceAlertController {

    private final PriceAlertService service;

    public PriceAlertController(PriceAlertService service) {
        this.service = service;
    }

    @GetMapping("/api/price-alerts")
    public ResponseEntity<ApiResponse<List<PriceAlertResponse>>> list(@RequestHeader("X-User-Id") UUID userId) {
        return ResponseEntity.ok(ApiResponse.of(service.list(userId)));
    }

    /** 201 for a new alert, 200 with the existing one for the same search. */
    @PostMapping("/api/price-alerts")
    public ResponseEntity<ApiResponse<PriceAlertResponse>> create(@RequestHeader("X-User-Id") UUID userId,
                                                                  @RequestBody(required = false) PriceAlertRequest request) {
        CreateResult r = service.create(userId, request);
        return ResponseEntity.status(r.created() ? HttpStatus.CREATED : HttpStatus.OK).body(ApiResponse.of(r.alert()));
    }

    @DeleteMapping("/api/price-alerts/{id}")
    public ResponseEntity<Void> delete(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id) {
        service.delete(userId, id);
        return ResponseEntity.noContent().build();
    }
}
