package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.dto.SplitDtos;
import com.waylo.packagebookingservice.service.SplitService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** payment-service only (service token, /internal/orders allowlist). Idempotent. */
@RestController
public class InternalSplitController {

    private final SplitService splitService;

    public InternalSplitController(SplitService splitService) {
        this.splitService = splitService;
    }

    @PostMapping("/internal/orders/{id}/split/shares/{shareId}/paid")
    public ResponseEntity<ApiResponse<SplitDtos.SplitResponse>> paid(@PathVariable UUID id, @PathVariable UUID shareId,
            @RequestBody(required = false) SplitDtos.SharePaidRequest request) {
        return ResponseEntity.ok(ApiResponse.of(splitService.markSharePaid(id, shareId,
                request == null ? null : request.intentId(), request == null ? null : request.payerId()), "Share marked paid"));
    }
}
