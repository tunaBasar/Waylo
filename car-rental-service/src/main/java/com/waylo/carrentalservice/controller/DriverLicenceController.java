package com.waylo.carrentalservice.controller;

import com.waylo.carrentalservice.domain.LicenceStatus;
import com.waylo.carrentalservice.dto.ApiResponse;
import com.waylo.carrentalservice.dto.LicenceDtos.AdminLicenceResponse;
import com.waylo.carrentalservice.dto.LicenceDtos.LicenceRejectRequest;
import com.waylo.carrentalservice.dto.LicenceDtos.LicenceResponse;
import com.waylo.carrentalservice.service.DriverLicenceService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Customer (own record only) and admin endpoints of the driving licence (DRIVER-LICENCE-CONTRACT.md). */
@RestController
public class DriverLicenceController {

    private final DriverLicenceService licences;

    public DriverLicenceController(DriverLicenceService licences) {
        this.licences = licences;
    }

    @GetMapping("/api/driver-licence")
    public ApiResponse<LicenceResponse> mine(@RequestHeader("X-User-Id") UUID user) {
        return ApiResponse.of(licences.mine(user));
    }

    @PostMapping(value = "/api/driver-licence", consumes = "multipart/form-data")
    public ApiResponse<LicenceResponse> upload(@RequestHeader("X-User-Id") UUID user,
                                               @RequestParam(value = "front", required = false) MultipartFile front,
                                               @RequestParam(value = "back", required = false) MultipartFile back,
                                               @RequestParam(value = "extra", required = false) MultipartFile extra,
                                               @RequestParam(value = "country", required = false) String country,
                                               @RequestParam(value = "fullName", required = false) String fullName,
                                               @RequestParam(value = "licenceClass", required = false) String licenceClass,
                                               @RequestParam(value = "birthDate", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate birthDate,
                                               @RequestParam(value = "issueDate", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate issueDate,
                                               @RequestParam(value = "expiryDate", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate expiryDate) {
        return ApiResponse.of(licences.upload(user, front, back, extra, fullName, licenceClass, birthDate, issueDate, expiryDate, country));
    }

    @GetMapping("/api/driver-licence/files/{side}")
    public ResponseEntity<byte[]> ownFile(@RequestHeader("X-User-Id") UUID user, @PathVariable String side) {
        return PartnerController.attachment(licences.ownFile(user, side));
    }

    @DeleteMapping("/api/driver-licence")
    public ApiResponse<Void> delete(@RequestHeader("X-User-Id") UUID user) {
        licences.delete(user);
        return ApiResponse.of(null);
    }

    /** Without page: every licence of the filter. With page and size (at most 100): that slice, total in X-Total-Count. */
    @GetMapping("/api/admin/driver-licences")
    public org.springframework.http.ResponseEntity<ApiResponse<List<AdminLicenceResponse>>> adminList(
            @RequestParam(value = "status", required = false) LicenceStatus status,
            @RequestParam(value = "country", required = false) String country,
            @RequestParam(value = "page", required = false) Integer page,
            @RequestParam(value = "size", defaultValue = "50") int size) {
        List<AdminLicenceResponse> all = licences.adminList(status, country);
        if (page == null) return org.springframework.http.ResponseEntity.ok(ApiResponse.of(all));
        int s = Math.min(Math.max(size, 1), 100);
        int from = Math.min(Math.max(page, 0) * s, all.size());
        return org.springframework.http.ResponseEntity.ok().header("X-Total-Count", String.valueOf(all.size()))
                .body(ApiResponse.of(all.subList(from, Math.min(from + s, all.size()))));
    }

    @GetMapping("/api/admin/driver-licences/{id}/files/{side}")
    public ResponseEntity<byte[]> adminFile(@PathVariable UUID id, @PathVariable String side) {
        return PartnerController.attachment(licences.adminFile(id, side));
    }

    @PostMapping("/api/admin/driver-licences/{id}/approve")
    public ApiResponse<AdminLicenceResponse> approve(@RequestHeader("X-User-Id") UUID admin, @PathVariable UUID id,
                                                     @RequestBody(required = false) com.waylo.carrentalservice.dto.LicenceDtos.LicenceApproveRequest req) {
        return ApiResponse.of(licences.approve(admin, id, req == null ? null : req.licenceClass()));
    }

    @PostMapping("/api/admin/driver-licences/{id}/reject")
    public ApiResponse<AdminLicenceResponse> reject(@RequestHeader("X-User-Id") UUID admin, @PathVariable UUID id,
                                                    @Valid @RequestBody LicenceRejectRequest req) {
        return ApiResponse.of(licences.reject(admin, id, req.reason()));
    }
}
