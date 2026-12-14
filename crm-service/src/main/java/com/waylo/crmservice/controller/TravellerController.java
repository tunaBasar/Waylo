package com.waylo.crmservice.controller;

import com.waylo.crmservice.dto.ApiResponse;
import com.waylo.crmservice.dto.TravellerDtos.TravellerRequest;
import com.waylo.crmservice.dto.TravellerDtos.TravellerResponse;
import com.waylo.crmservice.service.TravellerService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** Saved travellers "Yolcularım" (SAVED-TRAVELLERS-CONTRACT.md 2). The caller's X-User-Id only; another customer's id is 404. */
@RestController
@RequestMapping("/api/customers/me/travellers")
public class TravellerController {

    private final TravellerService service;

    public TravellerController(TravellerService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<TravellerResponse>>> list(@RequestHeader("X-User-Id") UUID userId) {
        return ResponseEntity.ok(ApiResponse.of(service.list(userId)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<TravellerResponse>> create(@RequestHeader("X-User-Id") UUID userId,
                                                                 @RequestBody TravellerRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.create(userId, request)));
    }

    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<TravellerResponse>> update(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id,
                                                                 @RequestBody TravellerRequest request) {
        return ResponseEntity.ok(ApiResponse.of(service.update(userId, id, request)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id) {
        service.delete(userId, id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/used")
    public ResponseEntity<Void> used(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id) {
        service.markUsed(userId, id);
        return ResponseEntity.noContent().build();
    }
}
