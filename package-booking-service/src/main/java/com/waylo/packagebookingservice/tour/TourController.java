package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.dto.ApiResponse;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** DECISIONS-3112-CONTRACT 8: public, partner and admin endpoints of tours and agency documents (docs/API-DOCS.md "Tours"). */
@RestController
public class TourController {

    private static final String PUBLIC = "/api/tours";
    private static final String PARTNER = "/api/partner/organizations/{orgId}/tours";
    private static final String DOCS = "/api/partner/organizations/{orgId}/agency-documents";
    private static final String ADMIN = "/api/admin/tours";
    private static final String ADMIN_DOCS = "/api/admin/agency-documents";

    private final TourService tours;
    private final TourFileService files;
    private final TourDepartureCancelService cancels;

    public TourController(TourService tours, TourFileService files, TourDepartureCancelService cancels) {
        this.tours = tours;
        this.files = files;
        this.cancels = cancels;
    }

    // ---- public ----

    @GetMapping(PUBLIC)
    public ResponseEntity<ApiResponse<TourDtos.PublicPage>> publicList(@RequestParam(required = false) String city,
                                                                       @RequestParam(required = false) String to,
                                                                       @RequestParam(required = false) String dateFrom,
                                                                       @RequestParam(required = false) String dateTo,
                                                                       @RequestParam(required = false) Integer minDays,
                                                                       @RequestParam(required = false) Integer maxDays,
                                                                       @RequestParam(required = false) java.math.BigDecimal maxPrice,
                                                                       @RequestParam(required = false) String sort,
                                                                       @RequestParam(defaultValue = "0") int page,
                                                                       @RequestParam(defaultValue = "12") int size) {
        // D127: every filter optional; an impossible one is 400 TOUR_QUERY_INVALID with the field name
        TourSearch.Query q = TourSearch.Query.of(city, to, dateFrom, dateTo, minDays, maxDays, maxPrice, sort);
        return ResponseEntity.ok(ApiResponse.of(tours.publicList(q, page, size)));
    }

    /** D127: places and departure cities on sale now with their tour count, for the search suggestions (at most 50). */
    @GetMapping(PUBLIC + "/places")
    public ResponseEntity<ApiResponse<List<TourDtos.PublicPlace>>> publicPlaces() {
        return ResponseEntity.ok(ApiResponse.of(tours.publicPlaces()));
    }

    @GetMapping(PUBLIC + "/{id}")
    public ResponseEntity<ApiResponse<TourDtos.PublicTour>> publicGet(@PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(tours.publicGet(id)));
    }

    @GetMapping(PUBLIC + "/{id}/photos/{photoId}")
    public ResponseEntity<byte[]> publicPhoto(@PathVariable UUID id, @PathVariable UUID photoId) {
        return file(files.publicPhoto(id, photoId), "public, max-age=3600");
    }

    // ---- partner: tours ----

    @GetMapping(PARTNER)
    public ResponseEntity<ApiResponse<List<TourDtos.Managed>>> partnerList(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId) {
        return ResponseEntity.ok(ApiResponse.of(tours.partnerList(userId, orgId)));
    }

    @PostMapping(PARTNER)
    public ResponseEntity<ApiResponse<TourDtos.Managed>> partnerCreate(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId,
            @RequestBody TourDtos.Request body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(tours.partnerCreate(userId, orgId, body), "Tour created"));
    }

    @GetMapping(PARTNER + "/{id}")
    public ResponseEntity<ApiResponse<TourDtos.Managed>> partnerGet(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(tours.partnerGet(userId, orgId, id)));
    }

    @PutMapping(PARTNER + "/{id}")
    public ResponseEntity<ApiResponse<TourDtos.Managed>> partnerUpdate(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id,
            @RequestBody TourDtos.Request body) {
        return ResponseEntity.ok(ApiResponse.of(tours.partnerUpdate(userId, orgId, id, body), "Tour updated"));
    }

    @PostMapping(PARTNER + "/{id}/submit")
    public ResponseEntity<ApiResponse<TourDtos.Managed>> submit(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(tours.submit(userId, orgId, id), "Tour submitted"));
    }

    @PostMapping(PARTNER + "/{id}/withdraw")
    public ResponseEntity<ApiResponse<TourDtos.Managed>> withdraw(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(tours.withdraw(userId, orgId, id), "Tour withdrawn"));
    }

    @DeleteMapping(PARTNER + "/{id}")
    public ResponseEntity<Void> partnerArchive(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id) {
        tours.partnerArchive(userId, orgId, id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping(value = PARTNER + "/{id}/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<TourDtos.Photo>> uploadPhoto(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id,
            @RequestPart("file") MultipartFile file, @RequestParam(value = "credit", required = false) String credit) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(files.uploadPhoto(userId, orgId, id, file, credit), "Photo uploaded"));
    }

    @GetMapping(PARTNER + "/{id}/photos/{photoId}")
    public ResponseEntity<byte[]> partnerPhoto(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id,
            @PathVariable UUID photoId) {
        return file(files.partnerPhoto(userId, orgId, id, photoId), "private, no-store");
    }

    @DeleteMapping(PARTNER + "/{id}/photos/{photoId}")
    public ResponseEntity<Void> deletePhoto(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id,
            @PathVariable UUID photoId) {
        files.deletePhoto(userId, orgId, id, photoId);
        return ResponseEntity.noContent().build();
    }

    // ---- partner: departures ----

    @PostMapping(PARTNER + "/{id}/departures")
    public ResponseEntity<ApiResponse<TourDtos.Departure>> addDeparture(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id,
            @RequestBody TourDtos.DepartureRequest body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(tours.addDeparture(userId, orgId, id, body), "Departure added"));
    }

    @PutMapping(PARTNER + "/{id}/departures/{departureId}")
    public ResponseEntity<ApiResponse<TourDtos.Departure>> updateDeparture(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id,
            @PathVariable UUID departureId, @RequestBody TourDtos.DepartureRequest body) {
        return ResponseEntity.ok(ApiResponse.of(tours.updateDeparture(userId, orgId, id, departureId, body), "Departure updated"));
    }

    @PostMapping(PARTNER + "/{id}/departures/{departureId}/state")
    public ResponseEntity<ApiResponse<TourDtos.Departure>> departureState(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id,
            @PathVariable UUID departureId, @RequestBody TourDtos.StateRequest body) {
        return ResponseEntity.ok(ApiResponse.of(tours.setDepartureState(userId, orgId, id, departureId,
                body == null ? null : body.state()), "Departure updated"));
    }

    /** DECISIONS-3112 8.4 "Yine de yap": run the departure below its minimum (state GUARANTEED, sales go on). */
    @PostMapping(PARTNER + "/{id}/departures/{departureId}/go")
    public ResponseEntity<ApiResponse<TourDtos.Departure>> runAnyway(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id,
            @PathVariable UUID departureId) {
        return ResponseEntity.ok(ApiResponse.of(tours.setDepartureState(userId, orgId, id, departureId, "GUARANTEED"),
                "Departure runs"));
    }

    @PostMapping(PARTNER + "/{id}/departures/{departureId}/cancel")
    public ResponseEntity<ApiResponse<TourDepartureCancelService.Result>> cancelDeparture(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id,
            @PathVariable UUID departureId, @RequestBody(required = false) TourDtos.CancelRequest body) {
        return ResponseEntity.ok(ApiResponse.of(cancels.cancel(userId, orgId, id, departureId,
                body == null ? null : body.reason()), "Departure cancelled"));
    }

    @GetMapping(PARTNER + "/{id}/departures/{departureId}/travellers")
    public ResponseEntity<ApiResponse<List<TourDtos.ManifestRow>>> travellers(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id,
            @PathVariable UUID departureId) {
        return ResponseEntity.ok(ApiResponse.of(tours.manifest(userId, orgId, id, departureId)));
    }

    // ---- partner: agency documents ----

    @GetMapping(DOCS)
    public ResponseEntity<ApiResponse<List<TourDtos.Document>>> documents(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId) {
        return ResponseEntity.ok(ApiResponse.of(files.listDocuments(userId, orgId)));
    }

    @PostMapping(value = DOCS, consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<TourDtos.Document>> uploadDocument(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId,
            @RequestPart("file") MultipartFile file, @RequestParam("type") String type,
            @RequestParam("documentNumber") String documentNumber,
            @RequestParam(value = "validUntil", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate validUntil,
            @RequestParam(value = "insurer", required = false) String insurer,
            @RequestParam(value = "validFrom", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate validFrom) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(files.uploadDocument(userId, orgId, file, type, documentNumber, validUntil, insurer, validFrom),
                        "Document uploaded"));
    }

    @GetMapping(DOCS + "/{id}/file")
    public ResponseEntity<byte[]> documentFile(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId, @PathVariable UUID id) {
        return file(files.partnerDocumentFile(userId, orgId, id), "private, no-store");
    }

    // ---- admin ----

    @GetMapping(ADMIN)
    public ResponseEntity<ApiResponse<TourDtos.ManagedPage>> adminList(
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam(required = false) Tour.Status status,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok(ApiResponse.of(tours.adminList(role, status, page, size)));
    }

    /** DECISIONS-3112 8.4: departures whose minimum decision is due or overdue. */
    @GetMapping(ADMIN + "/departures/min-decisions")
    public ResponseEntity<ApiResponse<List<TourDtos.MinDecision>>> adminMinDecisions(
            @RequestHeader(value = "X-User-Role", required = false) String role) {
        return ResponseEntity.ok(ApiResponse.of(tours.adminMinDecisions(role)));
    }

    @GetMapping(ADMIN + "/{id}")
    public ResponseEntity<ApiResponse<TourDtos.Managed>> adminGet(
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(tours.adminGet(role, id)));
    }

    @PostMapping(ADMIN + "/{id}/publish")
    public ResponseEntity<ApiResponse<TourDtos.Managed>> publish(
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(tours.publish(role, id), "Tour published"));
    }

    @PostMapping(ADMIN + "/{id}/reject")
    public ResponseEntity<ApiResponse<TourDtos.Managed>> reject(
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id,
            @RequestBody(required = false) TourDtos.RejectRequest body) {
        return ResponseEntity.ok(ApiResponse.of(tours.reject(role, id, body == null ? null : body.reason()), "Tour returned"));
    }

    @GetMapping(ADMIN + "/photos/{photoId}")
    public ResponseEntity<byte[]> adminPhoto(
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID photoId) {
        return file(files.adminPhoto(role, photoId), "private, no-store");
    }

    @PostMapping(ADMIN + "/photos/{photoId}/approve")
    public ResponseEntity<ApiResponse<TourDtos.Photo>> approvePhoto(
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID photoId) {
        return ResponseEntity.ok(ApiResponse.of(files.reviewPhoto(role, photoId, true, null), "Photo approved"));
    }

    @PostMapping(ADMIN + "/photos/{photoId}/reject")
    public ResponseEntity<ApiResponse<TourDtos.Photo>> rejectPhoto(
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID photoId,
            @RequestBody(required = false) TourDtos.RejectRequest body) {
        return ResponseEntity.ok(ApiResponse.of(files.reviewPhoto(role, photoId, false, body == null ? null : body.reason()), "Photo rejected"));
    }

    @GetMapping(ADMIN_DOCS)
    public ResponseEntity<ApiResponse<List<TourDtos.Document>>> adminDocuments(
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam(required = false) String status) {
        return ResponseEntity.ok(ApiResponse.of(files.adminDocuments(role, status)));
    }

    @GetMapping(ADMIN_DOCS + "/{id}/file")
    public ResponseEntity<byte[]> adminDocumentFile(
            @RequestHeader(value = "X-User-Role", required = false) String role, @PathVariable UUID id) {
        return file(files.adminDocumentFile(role, id), "private, no-store");
    }

    @PostMapping(ADMIN_DOCS + "/{id}/approve")
    public ResponseEntity<ApiResponse<TourDtos.Document>> approveDocument(
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestHeader(value = "X-User-Id", required = false) UUID adminId, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(files.reviewDocument(role, adminId, id, true, null), "Document approved"));
    }

    @PostMapping(ADMIN_DOCS + "/{id}/reject")
    public ResponseEntity<ApiResponse<TourDtos.Document>> rejectDocument(
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestHeader(value = "X-User-Id", required = false) UUID adminId, @PathVariable UUID id,
            @RequestBody(required = false) TourDtos.RejectRequest body) {
        return ResponseEntity.ok(ApiResponse.of(files.reviewDocument(role, adminId, id, false, body == null ? null : body.reason()),
                "Document rejected"));
    }

    private static ResponseEntity<byte[]> file(TourFileService.StoredFile f, String cache) {
        ResponseEntity.BodyBuilder b = ResponseEntity.ok().contentType(MediaType.parseMediaType(f.contentType()))
                .header(HttpHeaders.CACHE_CONTROL, cache).header("X-Content-Type-Options", "nosniff");
        if (f.fileName() != null) {
            b = b.header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + f.fileName().replace("\"", "") + "\"");
        }
        return b.body(f.content());
    }
}
