package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.service.OpenBusinessService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * D144 1: open business of a user, asked by auth-service before an account is closed (X-Service-Token, caller allowlist
 * auth-service only, never routed by the gateway). auth-service knows no orders: this is its only question about them.
 */
@RestController
@RequestMapping("/internal/user-business")
public class InternalUserBusinessController {

    private final OpenBusinessService openBusiness;

    public InternalUserBusinessController(OpenBusinessService openBusiness) {
        this.openBusiness = openBusiness;
    }

    @GetMapping("/{userId}")
    public ResponseEntity<ApiResponse<OpenBusinessService.OpenBusiness>> get(@PathVariable UUID userId) {
        return ResponseEntity.ok(ApiResponse.of(openBusiness.of(userId)));
    }

    /** At the closing: unpaid orders cancelled, unpaid split invitations declined; answers what is left. Idempotent. */
    @PostMapping("/{userId}/close-unpaid")
    public ResponseEntity<ApiResponse<OpenBusinessService.OpenBusiness>> closeUnpaid(@PathVariable UUID userId) {
        return ResponseEntity.ok(ApiResponse.of(openBusiness.closeUnpaid(userId)));
    }
}
