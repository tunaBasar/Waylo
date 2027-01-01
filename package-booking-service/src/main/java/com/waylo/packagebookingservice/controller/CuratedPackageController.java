package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.domain.CuratedPackage;
import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.dto.CuratedPackageDtos.ManagedPackage;
import com.waylo.packagebookingservice.dto.CuratedPackageDtos.ManagedPage;
import com.waylo.packagebookingservice.dto.CuratedPackageDtos.PublicPackage;
import com.waylo.packagebookingservice.dto.CuratedPackageDtos.PublicPage;
import com.waylo.packagebookingservice.dto.CuratedPackageDtos.RejectRequest;
import com.waylo.packagebookingservice.dto.CuratedPackageDtos.Request;
import com.waylo.packagebookingservice.service.CuratedPackageService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** D118 curated packages (CURATED-PACKAGES-CONTRACT.md 4.1-4.3): public, partner and admin endpoints. */
@RestController
public class CuratedPackageController {

    private static final String PUBLIC = "/api/curated-packages";
    private static final String PARTNER = "/api/partner/organizations/{orgId}/curated-packages";
    private static final String ADMIN = "/api/admin/curated-packages";

    private final CuratedPackageService service;

    public CuratedPackageController(CuratedPackageService service) {
        this.service = service;
    }

    // ---- public ----

    @GetMapping(PUBLIC)
    public ResponseEntity<ApiResponse<PublicPage>> publicList(@RequestParam(required = false) String city,
                                                              @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate dateFrom,
                                                              @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate dateTo,
                                                              @RequestParam(defaultValue = "0") int page,
                                                              @RequestParam(defaultValue = "12") int size) {
        return ResponseEntity.ok(ApiResponse.of(service.publicList(city, dateFrom, dateTo, page, size)));
    }

    @GetMapping(PUBLIC + "/{id}")
    public ResponseEntity<ApiResponse<PublicPackage>> publicGet(@PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.publicGet(id)));
    }

    // ---- partner ----

    @GetMapping(PARTNER)
    public ResponseEntity<ApiResponse<List<ManagedPackage>>> partnerList(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId) {
        return ResponseEntity.ok(ApiResponse.of(service.partnerList(userId, orgId)));
    }

    @PostMapping(PARTNER)
    public ResponseEntity<ApiResponse<ManagedPackage>> partnerCreate(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId,
            @RequestBody Request body) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(service.partnerCreate(userId, orgId, body), "Package created"));
    }

    @GetMapping(PARTNER + "/{id}")
    public ResponseEntity<ApiResponse<ManagedPackage>> partnerGet(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId,
            @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.partnerGet(userId, orgId, id)));
    }

    @PutMapping(PARTNER + "/{id}")
    public ResponseEntity<ApiResponse<ManagedPackage>> partnerUpdate(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId,
            @PathVariable UUID id, @RequestBody Request body) {
        return ResponseEntity.ok(ApiResponse.of(service.partnerUpdate(userId, orgId, id, body), "Package updated"));
    }

    @PostMapping(PARTNER + "/{id}/submit")
    public ResponseEntity<ApiResponse<ManagedPackage>> submit(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId,
            @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.submit(userId, orgId, id), "Package submitted"));
    }

    @PostMapping(PARTNER + "/{id}/withdraw")
    public ResponseEntity<ApiResponse<ManagedPackage>> withdraw(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId,
            @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.withdraw(userId, orgId, id), "Package withdrawn"));
    }

    @DeleteMapping(PARTNER + "/{id}")
    public ResponseEntity<Void> partnerArchive(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId,
            @PathVariable UUID id) {
        service.partnerArchive(userId, orgId, id);
        return ResponseEntity.noContent().build();
    }

    // ---- admin ----

    @GetMapping(ADMIN)
    public ResponseEntity<ApiResponse<ManagedPage>> adminList(
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam(required = false) CuratedPackage.Status status,
            @RequestParam(required = false) CuratedPackage.OwnerType ownerType,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok(ApiResponse.of(service.adminList(role, status, ownerType, page, size)));
    }

    @GetMapping(ADMIN + "/{id}")
    public ResponseEntity<ApiResponse<ManagedPackage>> adminGet(
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.adminGet(role, id)));
    }

    @PostMapping(ADMIN)
    public ResponseEntity<ApiResponse<ManagedPackage>> adminCreate(
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestBody Request body) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(service.adminCreate(role, userId, body), "Package created"));
    }

    @PutMapping(ADMIN + "/{id}")
    public ResponseEntity<ApiResponse<ManagedPackage>> adminUpdate(
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id,
            @RequestBody Request body) {
        return ResponseEntity.ok(ApiResponse.of(service.adminUpdate(role, id, body), "Package updated"));
    }

    @PostMapping(ADMIN + "/{id}/publish")
    public ResponseEntity<ApiResponse<ManagedPackage>> publish(
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.publish(role, id), "Package published"));
    }

    @PostMapping(ADMIN + "/{id}/reject")
    public ResponseEntity<ApiResponse<ManagedPackage>> reject(
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id,
            @RequestBody(required = false) RejectRequest body) {
        return ResponseEntity.ok(ApiResponse.of(service.reject(role, id, body == null ? null : body.reason()),
                "Package rejected"));
    }

    @PostMapping(ADMIN + "/{id}/unpublish")
    public ResponseEntity<ApiResponse<ManagedPackage>> unpublish(
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.unpublish(role, id), "Package unpublished"));
    }

    @DeleteMapping(ADMIN + "/{id}")
    public ResponseEntity<Void> adminArchive(
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id) {
        service.adminArchive(role, id);
        return ResponseEntity.noContent().build();
    }
}
