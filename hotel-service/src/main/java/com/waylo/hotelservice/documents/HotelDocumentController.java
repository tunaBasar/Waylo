package com.waylo.hotelservice.documents;

import com.waylo.hotelservice.documents.HotelDocumentDtos.AdminDocumentView;
import com.waylo.hotelservice.documents.HotelDocumentDtos.CertificateNumber;
import com.waylo.hotelservice.documents.HotelDocumentDtos.DocumentView;
import com.waylo.hotelservice.documents.HotelDocumentDtos.RejectRequest;
import com.waylo.hotelservice.documents.HotelDocumentDtos.StatusView;
import com.waylo.hotelservice.documents.HotelDocumentDtos.StoredFile;
import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.exception.AccessDeniedException;
import com.waylo.hotelservice.exception.AuthenticationRequiredException;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.security.HotelAccessGuard;
import com.waylo.hotelservice.service.HotelService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
public class HotelDocumentController {

    private final HotelDocumentService service;
    private final HotelAccessGuard guard;
    private final HotelService hotelService;

    public HotelDocumentController(HotelDocumentService service, HotelAccessGuard guard, HotelService hotelService) {
        this.service = service;
        this.guard = guard;
        this.hotelService = hotelService;
    }

    // ---- partner (HOTEL_CREATE guard first, it also works for a PENDING organization)

    @GetMapping("/api/partner/organizations/{orgId}/hotel-documents")
    public ResponseEntity<ApiResponse<List<DocumentView>>> list(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId) {
        guard.requireCreate(userId, orgId);
        return ResponseEntity.ok(ApiResponse.of(service.list(orgId)));
    }

    @PostMapping(value = "/api/partner/organizations/{orgId}/hotel-documents", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<DocumentView>> upload(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId,
            @RequestPart(value = "file", required = false) MultipartFile file,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String documentNumber,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate validUntil,
            @RequestParam(required = false) UUID hotelId) {
        guard.requireCreate(userId, orgId);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(service.upload(userId, orgId, file, type, documentNumber, validUntil, hotelId),
                        "Document uploaded"));
    }

    @GetMapping("/api/partner/organizations/{orgId}/hotel-documents/status")
    public ResponseEntity<ApiResponse<StatusView>> status(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId) {
        guard.requireCreate(userId, orgId);
        return ResponseEntity.ok(ApiResponse.of(service.status(orgId)));
    }

    @GetMapping("/api/partner/organizations/{orgId}/hotel-documents/{id}/file")
    public ResponseEntity<byte[]> partnerFile(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId,
            @PathVariable UUID id) {
        guard.requireCreate(userId, orgId);
        return file(service.partnerFile(orgId, id));
    }

    // ---- public

    @GetMapping("/api/hotels/{id}/tourism-certificate")
    public ResponseEntity<CertificateNumber> publicNumber(@PathVariable UUID id) {
        if (!hotelService.isPublic(id)) {
            throw new ResourceNotFoundException("Hotel", "id", id);
        }
        return ResponseEntity.ok(service.publicNumber(id));
    }

    // ---- admin

    @GetMapping("/api/admin/hotel-documents")
    public ResponseEntity<ApiResponse<List<AdminDocumentView>>> adminList(
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam(required = false, defaultValue = "PENDING") String status,
            @RequestParam(required = false) Integer page,
            @RequestParam(defaultValue = "50") int size) {
        requireAdmin(role);
        if (page != null) {
            // one page (hog 01.01.2027), total in X-Total-Count; without page the whole status list as before
            HotelDocumentService.AdminPage p = service.adminPage(status, page, size);
            return ResponseEntity.ok().header("X-Total-Count", String.valueOf(p.total())).body(ApiResponse.of(p.items()));
        }
        return ResponseEntity.ok(ApiResponse.of(service.adminList(status)));
    }

    @GetMapping("/api/admin/hotel-documents/number-usage")
    public ResponseEntity<ApiResponse<List<HotelDocumentDtos.NumberUsage>>> numberUsage(
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam(required = false) String number) {
        requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(service.numberUsage(number)));
    }

    @GetMapping("/api/admin/hotels/without-certificate")
    public ResponseEntity<ApiResponse<List<HotelDocumentDtos.HotelWithoutCertificate>>> withoutCertificate(
            @RequestHeader(value = "X-User-Role", required = false) String role) {
        requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(service.hotelsWithoutCertificate()));
    }

    @GetMapping("/api/admin/hotel-documents/{id}/file")
    public ResponseEntity<byte[]> adminFile(@RequestHeader(value = "X-User-Role", required = false) String role,
                                            @PathVariable UUID id) {
        requireAdmin(role);
        return file(service.adminFile(id));
    }

    @PostMapping("/api/admin/hotel-documents/{id}/approve")
    public ResponseEntity<ApiResponse<DocumentView>> approve(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id) {
        requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(service.approve(requireUser(userId), id), "Document approved"));
    }

    @PostMapping("/api/admin/hotel-documents/{id}/reject")
    public ResponseEntity<ApiResponse<DocumentView>> reject(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id,
            @RequestBody(required = false) RejectRequest body) {
        requireAdmin(role);
        return ResponseEntity.ok(ApiResponse.of(
                service.reject(requireUser(userId), id, body == null ? null : body.reason()), "Document rejected"));
    }

    private static void requireAdmin(String role) {
        if (!"ADMIN".equals(role)) {
            throw new AccessDeniedException("Administrator role required");
        }
    }

    private static UUID requireUser(UUID userId) {
        if (userId == null) {
            throw new AuthenticationRequiredException("Authentication required");
        }
        return userId;
    }

    private static ResponseEntity<byte[]> file(StoredFile f) {
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(f.contentType()))
                .cacheControl(CacheControl.noStore().cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .header("Content-Disposition", "inline")
                .body(f.content());
    }
}
