package com.waylo.crmservice.controller;

import com.waylo.crmservice.domain.SupportCase;
import com.waylo.crmservice.dto.ApiResponse;
import com.waylo.crmservice.dto.SupportDtos.*;
import com.waylo.crmservice.exception.AccessDeniedException;
import com.waylo.crmservice.service.SupportCaseService;
import jakarta.validation.Valid;
import com.waylo.crmservice.domain.SupportMessagePhoto;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** RM-36 support cases. Identity comes from the gateway (X-User-Id / X-User-Role). There is no live chat. */
@RestController
public class SupportCaseController {

    private final SupportCaseService service;

    public SupportCaseController(SupportCaseService service) {
        this.service = service;
    }

    @GetMapping("/api/support/capabilities")
    public ResponseEntity<ApiResponse<Capabilities>> capabilities() {
        return ResponseEntity.ok(ApiResponse.of(Capabilities.current()));
    }

    // ---- customer ----

    @PostMapping("/api/me/support-cases")
    public ResponseEntity<ApiResponse<CaseResponse>> open(@RequestHeader("X-User-Id") UUID userId, @Valid @RequestBody OpenCaseRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.open(userId, req)));
    }

    @GetMapping("/api/me/support-cases")
    public ResponseEntity<ApiResponse<List<CaseResponse>>> mine(@RequestHeader("X-User-Id") UUID userId) {
        return ResponseEntity.ok(ApiResponse.of(service.listMine(userId)));
    }

    @GetMapping("/api/me/support-cases/{id}")
    public ResponseEntity<ApiResponse<CaseResponse>> mineById(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.getMine(userId, id)));
    }

    @PostMapping("/api/me/support-cases/{id}/messages")
    public ResponseEntity<ApiResponse<CaseResponse>> mineReply(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id,
                                                              @Valid @RequestBody MessageRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.customerReply(userId, id, req.body())));
    }

    @PostMapping("/api/me/support-cases/{id}/close")
    public ResponseEntity<ApiResponse<CaseResponse>> mineClose(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.closeMine(userId, id)));
    }

    // ---- partner (RESERVATION_READ on the organization) ----

    @GetMapping("/api/partner/organizations/{orgId}/support-cases")
    public ResponseEntity<ApiResponse<List<CaseResponse>>> partnerList(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID orgId) {
        return ResponseEntity.ok(ApiResponse.of(service.listForOrganization(userId, orgId)));
    }

    @GetMapping("/api/partner/organizations/{orgId}/support-cases/{id}")
    public ResponseEntity<ApiResponse<CaseResponse>> partnerGet(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID orgId,
                                                               @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(service.getForOrganization(userId, orgId, id)));
    }

    @PostMapping("/api/partner/organizations/{orgId}/support-cases/{id}/messages")
    public ResponseEntity<ApiResponse<CaseResponse>> partnerReply(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID orgId,
                                                                 @PathVariable UUID id, @Valid @RequestBody MessageRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.partnerReply(userId, orgId, id, req.body(), req.photoIds() == null ? List.of() : req.photoIds())));
    }

    /** D134: a photo for the company's answer in a dispute, sent with the next message (photoIds). */
    @PostMapping(value = "/api/partner/organizations/{orgId}/support-cases/{id}/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<PhotoResponse>> partnerPhoto(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID orgId,
                                                                  @PathVariable UUID id, @RequestPart("file") MultipartFile file) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.partnerUploadPhoto(userId, orgId, id, file)));
    }

    @GetMapping("/api/partner/organizations/{orgId}/support-cases/{id}/photos/{photoId}")
    public ResponseEntity<byte[]> partnerPhotoFile(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID orgId,
                                                   @PathVariable UUID id, @PathVariable UUID photoId) {
        return file(service.photoForOrganization(userId, orgId, id, photoId));
    }

    @GetMapping("/api/me/support-cases/{id}/photos/{photoId}")
    public ResponseEntity<byte[]> minePhotoFile(@RequestHeader("X-User-Id") UUID userId, @PathVariable UUID id, @PathVariable UUID photoId) {
        return file(service.photoForCustomer(userId, id, photoId));
    }

    static ResponseEntity<byte[]> file(SupportMessagePhoto p) {
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(p.getContentType()))
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=300")
                .header("X-Content-Type-Options", "nosniff")
                .body(p.getData());
    }

    // ---- admin ----

    /** D134 "Bekleyen işler": open car return disputes older than three days (own source, not the paged list). */
    @GetMapping("/api/admin/support-cases/disputes-waiting")
    public ResponseEntity<ApiResponse<WaitingDisputes>> adminWaitingDisputes(@RequestHeader(value = "X-User-Role", required = false) String role) {
        requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(service.waitingDisputes(java.time.Instant.now())));
    }

    /** D134 "Firmaya sor". */
    @PostMapping("/api/admin/support-cases/{id}/company-question")
    public ResponseEntity<ApiResponse<CaseResponse>> adminAskCompany(@RequestHeader("X-User-Id") UUID userId,
                                                                    @RequestHeader(value = "X-User-Role", required = false) String role,
                                                                    @PathVariable UUID id, @Valid @RequestBody MessageRequest req) {
        requireAdmin(role);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.adminAskCompany(userId, id, req.body())));
    }

    /** D134: outcome of a dispute, information only. */
    @PostMapping("/api/admin/support-cases/{id}/outcome")
    public ResponseEntity<ApiResponse<CaseResponse>> adminDecide(@RequestHeader("X-User-Id") UUID userId,
                                                                @RequestHeader(value = "X-User-Role", required = false) String role,
                                                                @PathVariable UUID id, @Valid @RequestBody OutcomeRequest req) {
        requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(service.adminDecide(userId, id, req)));
    }

    @GetMapping("/api/admin/support-cases/{id}/photos/{photoId}")
    public ResponseEntity<byte[]> adminPhotoFile(@RequestHeader(value = "X-User-Role", required = false) String role,
                                                 @PathVariable UUID id, @PathVariable UUID photoId) {
        requireAdmin(role);
        return file(service.photoForAdmin(id, photoId));
    }

    @GetMapping("/api/admin/support-cases")
    public ResponseEntity<ApiResponse<List<CaseResponse>>> adminList(@RequestHeader("X-User-Id") UUID userId,
                                                                    @RequestHeader(value = "X-User-Role", required = false) String role,
                                                                    @RequestParam(required = false) SupportCase.Status status,
                                                                    @RequestParam(required = false) Integer page,
                                                                    @RequestParam(defaultValue = "50") int size,
                                                                    @RequestParam(defaultValue = "false") boolean open) {
        requireAdmin(role);
        if (page == null) return ResponseEntity.ok(ApiResponse.of(service.listAll(status)));
        SupportCaseService.CasePage p = service.page(status, open, page, size); // hog 01.01.2027: pages instead of a silent cap
        return ResponseEntity.ok().header("X-Total-Count", String.valueOf(p.total())).body(ApiResponse.of(p.items()));
    }

    @GetMapping("/api/admin/support-cases/{id}")
    public ResponseEntity<ApiResponse<CaseResponse>> adminGet(@RequestHeader("X-User-Id") UUID userId,
                                                             @RequestHeader(value = "X-User-Role", required = false) String role,
                                                             @PathVariable UUID id) {
        requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(service.getAny(id)));
    }

    @PostMapping("/api/admin/support-cases/{id}/messages")
    public ResponseEntity<ApiResponse<CaseResponse>> adminReply(@RequestHeader("X-User-Id") UUID userId,
                                                               @RequestHeader(value = "X-User-Role", required = false) String role,
                                                               @PathVariable UUID id, @Valid @RequestBody MessageRequest req) {
        requireAdmin(role);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.adminReply(userId, id, req.body(), Boolean.TRUE.equals(req.internal()))));
    }

    @PostMapping("/api/admin/support-cases/{id}/close")
    public ResponseEntity<ApiResponse<CaseResponse>> adminClose(@RequestHeader("X-User-Id") UUID userId,
                                                               @RequestHeader(value = "X-User-Role", required = false) String role,
                                                               @PathVariable UUID id) {
        requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(service.adminClose(id)));
    }

    static void requireAdmin(String role) {
        if (!"ADMIN".equals(role)) throw new AccessDeniedException("Admin role required");
    }
}
