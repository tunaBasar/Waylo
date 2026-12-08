package com.waylo.busservice.controller;

import com.waylo.busservice.domain.DocumentType;
import com.waylo.busservice.dto.ApiResponse;
import com.waylo.busservice.dto.BusDtos.*;
import com.waylo.busservice.service.BusService;
import com.waylo.busservice.service.DocumentService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/bus-partner/organizations/{orgId}")
public class PartnerBusController {

    private final BusService service;
    private final DocumentService documents;
    private final com.waylo.busservice.service.CompanySettingsService companySettings;
    private final com.waylo.busservice.service.ManifestService manifests;
    private final com.waylo.busservice.service.TripCancellationService tripCancellation;

    public PartnerBusController(BusService service, DocumentService documents,
                                com.waylo.busservice.service.CompanySettingsService companySettings,
                                com.waylo.busservice.service.ManifestService manifests,
                                com.waylo.busservice.service.TripCancellationService tripCancellation) {
        this.service = service;
        this.documents = documents;
        this.companySettings = companySettings;
        this.manifests = manifests;
        this.tripCancellation = tripCancellation;
    }

    /** Section 7: passenger list of one trip with full identities (U-ETDS), own trips only. */
    @GetMapping("/trips/{tripId}/manifest")
    public ApiResponse<TripManifest> manifest(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                              @PathVariable UUID tripId) {
        return ApiResponse.of(manifests.manifest(user, orgId, tripId));
    }

    /** Section 4: "Yan yana farklı cinsiyet satışına izin ver" (default false). */
    @GetMapping("/settings")
    public ApiResponse<CompanySettings> settings(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId) {
        return ApiResponse.of(companySettings.get(user, orgId));
    }

    @PutMapping("/settings")
    public ApiResponse<CompanySettings> updateSettings(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                                       @RequestBody CompanySettings req) {
        return ApiResponse.of(companySettings.update(user, orgId, req));
    }

    @GetMapping("/terminals")
    public ApiResponse<List<TerminalResponse>> terminals(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId) {
        service.listBuses(user, orgId); // access check only
        return ApiResponse.of(service.listTerminals(true));
    }

    @GetMapping("/buses")
    public ApiResponse<List<BusResponse>> buses(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId) {
        return ApiResponse.of(service.listBuses(user, orgId));
    }

    @PostMapping("/buses")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<BusResponse> createBus(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                              @Valid @RequestBody BusRequest req) {
        return ApiResponse.of(service.createBus(user, orgId, req));
    }

    @PutMapping("/buses/{id}")
    public ApiResponse<BusResponse> updateBus(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                              @PathVariable UUID id, @Valid @RequestBody BusRequest req) {
        return ApiResponse.of(service.updateBus(user, orgId, id, req));
    }

    @PostMapping("/buses/{id}/deactivate")
    public ApiResponse<BusResponse> deactivate(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                               @PathVariable UUID id) {
        return ApiResponse.of(service.setBusActive(user, orgId, id, false));
    }

    @PostMapping("/buses/{id}/activate")
    public ApiResponse<BusResponse> activate(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                             @PathVariable UUID id) {
        return ApiResponse.of(service.setBusActive(user, orgId, id, true));
    }

    @GetMapping("/trips")
    public ApiResponse<List<TripResponse>> trips(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId) {
        return ApiResponse.of(service.listTrips(user, orgId));
    }

    @PostMapping("/trips")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<TripResponse> createTrip(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                                @Valid @RequestBody TripRequest req) {
        return ApiResponse.of(service.createTrip(user, orgId, req));
    }

    public record CancelTripRequest(@jakarta.validation.constraints.Size(max = 500) String reason) { }

    /** Section 5.4: with sold tickets a reason is required and every ticket is refunded in full. Body optional. */
    @PostMapping("/trips/{id}/cancel")
    public ApiResponse<TripResponse> cancelTrip(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                                @PathVariable UUID id,
                                                @RequestBody(required = false) @Valid CancelTripRequest req) {
        return ApiResponse.of(tripCancellation.cancel(user, orgId, id, req == null ? null : req.reason()));
    }

    @GetMapping("/documents")
    public ApiResponse<List<DocumentResponse>> documents(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId) {
        return ApiResponse.of(documents.list(user, orgId));
    }

    @PostMapping(value = "/documents", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<DocumentResponse> upload(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId,
                                                @RequestPart("file") MultipartFile file,
                                                @RequestParam("type") DocumentType type,
                                                @RequestParam("documentNumber") String documentNumber,
                                                @RequestParam(value = "validUntil", required = false)
                                                @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate validUntil,
                                                @RequestParam(value = "busId", required = false) UUID busId,
                                                @RequestParam(value = "authorizationType", required = false)
                                                com.waylo.busservice.domain.AuthorizationType authorizationType,
                                                @RequestParam(value = "authorizationNumber", required = false)
                                                String authorizationNumber) {
        return ApiResponse.of(documents.upload(user, orgId, file, type, documentNumber, validUntil, busId,
                authorizationType, authorizationNumber));
    }

    @GetMapping("/documents/{id}/file")
    public ResponseEntity<byte[]> file(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId, @PathVariable UUID id) {
        return attachment(documents.partnerFile(user, orgId, id));
    }

    @GetMapping("/bookings")
    public ApiResponse<List<BookingResponse>> bookings(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId) {
        return ApiResponse.of(service.partnerBookings(user, orgId));
    }

    @GetMapping("/status")
    public ApiResponse<PartnerStatus> status(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId) {
        return ApiResponse.of(service.status(user, orgId));
    }

    static ResponseEntity<byte[]> attachment(DocumentService.StoredFile f) {
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(f.contentType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(f.fileName()).build().toString())
                .header("X-Content-Type-Options", "nosniff")
                .body(f.content());
    }
}
