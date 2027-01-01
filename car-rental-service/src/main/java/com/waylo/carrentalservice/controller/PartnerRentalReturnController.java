package com.waylo.carrentalservice.controller;

import com.waylo.carrentalservice.dto.ApiResponse;
import com.waylo.carrentalservice.service.RentalReturnService;
import com.waylo.carrentalservice.service.RentalReturnService.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

/** DECISIONS-3112 1.3, 1.7: the company's return record of a rental ("Dönüşü kaydet"). */
@RestController
@RequestMapping("/api/partner/organizations/{orgId}")
public class PartnerRentalReturnController {

    private final RentalReturnService returns;

    public PartnerRentalReturnController(RentalReturnService returns) { this.returns = returns; }

    @GetMapping("/rental-states")
    public ApiResponse<List<RentalState>> states(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId) {
        return ApiResponse.of(returns.partnerStates(user, orgId));
    }

    @GetMapping("/rentals/{id}/return")
    public ApiResponse<ReturnDetail> detail(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId, @PathVariable UUID id) {
        return ApiResponse.of(returns.partnerDetail(user, orgId, id));
    }

    @PostMapping("/rentals/{id}/return")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<ReturnDetail> record(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId, @PathVariable UUID id,
                                            @RequestBody ReturnRequest req) {
        return ApiResponse.of(returns.record(user, orgId, id, req));
    }

    @PostMapping("/rentals/{id}/pickup-values")
    public ApiResponse<RentalFacts> pickupValues(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId, @PathVariable UUID id,
                                                 @RequestBody PickupValues req) {
        return ApiResponse.of(returns.pickupValues(user, orgId, id, req));
    }

    @PostMapping(value = "/rentals/{id}/return/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<PhotoResponse> photo(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId, @PathVariable UUID id,
                                            @RequestPart("file") MultipartFile file) {
        return ApiResponse.of(returns.uploadPhoto(user, orgId, id, file));
    }

    /** Lane 2 A: optional photos at the handover ("Teslimde"), up to 8; read through the return photo path below. */
    @PostMapping(value = "/rentals/{id}/pickup/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<PhotoResponse> pickupPhoto(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId, @PathVariable UUID id,
                                                  @RequestPart("file") MultipartFile file) {
        return ApiResponse.of(returns.uploadPickupPhoto(user, orgId, id, file));
    }

    @GetMapping("/rentals/{id}/return/photos/{photoId}")
    public ResponseEntity<byte[]> photoFile(@RequestHeader("X-User-Id") UUID user, @PathVariable UUID orgId, @PathVariable UUID id,
                                            @PathVariable UUID photoId) {
        returns.requirePartner(user, orgId);
        return PartnerController.attachment(returns.photo(id, photoId, orgId, null, false));
    }
}
