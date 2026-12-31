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

/** DECISIONS-3112 1.6: "Dönüşü onaylanmayan kiralamalar" for operations, who can record the return with a reason. */
@RestController
@RequestMapping("/api/admin/car-rentals")
public class AdminRentalReturnController {

    private final RentalReturnService returns;

    public AdminRentalReturnController(RentalReturnService returns) { this.returns = returns; }

    @GetMapping("/return-overdue")
    public ApiResponse<List<OverdueRental>> overdue() { return ApiResponse.of(returns.overdue()); }

    @GetMapping("/{id}/return")
    public ApiResponse<ReturnDetail> detail(@PathVariable UUID id) { return ApiResponse.of(returns.adminDetail(id)); }

    @PostMapping("/{id}/return")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<ReturnDetail> record(@RequestHeader("X-User-Id") UUID admin, @PathVariable UUID id,
                                            @RequestBody ReturnRequest req) {
        return ApiResponse.of(returns.adminRecord(admin, id, req));
    }

    @PostMapping(value = "/{id}/return/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<PhotoResponse> photo(@RequestHeader("X-User-Id") UUID admin, @PathVariable UUID id,
                                            @RequestPart("file") MultipartFile file) {
        return ApiResponse.of(returns.adminUploadPhoto(admin, id, file));
    }

    @GetMapping("/{id}/return/photos/{photoId}")
    public ResponseEntity<byte[]> photoFile(@PathVariable UUID id, @PathVariable UUID photoId) {
        return PartnerController.attachment(returns.photo(id, photoId, null, null, true));
    }
}
