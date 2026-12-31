package com.waylo.hotelservice.bulkprice;

import com.waylo.hotelservice.bulkprice.BulkPriceDtos.BulkPriceOperationResponse;
import com.waylo.hotelservice.bulkprice.BulkPriceDtos.BulkPricePreview;
import com.waylo.hotelservice.bulkprice.BulkPriceDtos.BulkPriceRequest;
import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.exception.AuthenticationRequiredException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/partner/organizations/{orgId}/hotel-bulk-prices")
public class BulkPriceController {

    private final BulkPriceService service;

    public BulkPriceController(BulkPriceService service) {
        this.service = service;
    }

    @PostMapping("/preview")
    public ResponseEntity<ApiResponse<BulkPricePreview>> preview(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID orgId, @Valid @RequestBody BulkPriceRequest request) {
        service.authorize(requireUser(userId), orgId, request.hotelIds());
        return ResponseEntity.ok(ApiResponse.of(service.preview(request)));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<BulkPriceOperationResponse>> apply(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID orgId, @Valid @RequestBody BulkPriceRequest request) {
        service.authorize(requireUser(userId), orgId, request.hotelIds());
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(service.apply(orgId, userId, request)));
    }

    /** Last 20 operations of the organization; the caller must manage at least the listed hotels to undo. */
    @GetMapping
    public ResponseEntity<ApiResponse<List<BulkPriceOperationResponse>>> list(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID orgId) {
        requireUser(userId);
        List<BulkPriceOperationResponse> ops = service.list(orgId);
        // only operations whose every hotel the caller may manage are shown (also sets the RLS scope)
        List<BulkPriceOperationResponse> visible = ops.stream().filter(op -> {
            try {
                service.authorize(userId, orgId, op.hotelIds());
                return true;
            } catch (RuntimeException e) {
                return false;
            }
        }).toList();
        return ResponseEntity.ok(ApiResponse.of(visible));
    }

    @PostMapping("/{operationId}/undo")
    public ResponseEntity<ApiResponse<BulkPriceOperationResponse>> undo(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @PathVariable UUID orgId, @PathVariable UUID operationId) {
        requireUser(userId);
        service.authorize(userId, orgId, service.hotelsOf(orgId, operationId));
        return ResponseEntity.ok(ApiResponse.of(service.undo(orgId, userId, operationId)));
    }

    @ExceptionHandler(BulkUndoConflictException.class)
    public ResponseEntity<Map<String, Object>> conflict(BulkUndoConflictException e, HttpServletRequest request) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", 409);
        body.put("error", "BULK_PRICE_CHANGED_SINCE");
        body.put("message", e.getMessage());
        body.put("path", request.getRequestURI());
        body.put("timestamp", Instant.now().toString());
        body.put("nights", e.getNights());
        return ResponseEntity.status(HttpStatus.CONFLICT).body(body);
    }

    private static UUID requireUser(UUID userId) {
        if (userId == null) {
            throw new AuthenticationRequiredException("Authentication required");
        }
        return userId;
    }
}
