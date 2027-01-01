package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.dto.SplitDtos;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.service.SplitService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** w2: the split of an order for the admin money view (who paid, who not, deadline). ADMIN only, 200 with no data without a split. */
@RestController
public class AdminSplitController {

    private final SplitService splitService;

    public AdminSplitController(SplitService splitService) {
        this.splitService = splitService;
    }

    @GetMapping("/api/admin/orders/{id}/split")
    public ResponseEntity<ApiResponse<SplitDtos.SplitResponse>> get(@RequestHeader(value = "X-User-Role", required = false) String role,
                                                                   @PathVariable UUID id) {
        if (!"ADMIN".equals(role)) throw new AccessDeniedException("Administrator role required");
        return ResponseEntity.ok(ApiResponse.of(splitService.getForAdmin(id)));
    }
}
