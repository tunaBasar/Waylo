package com.waylo.packagebookingservice.controller;

import com.waylo.packagebookingservice.dto.ApiResponse;
import com.waylo.packagebookingservice.service.StatementService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.UUID;

/** COMPANY-CUSTOMERS-CONTRACT 2: "Döküm al" (JSON for the print page, CSV for Excel) and the cost code of an own order. */
@RestController
public class StatementController {

    private final StatementService service;
    private final com.waylo.packagebookingservice.service.AccountingSendService accounting;

    public StatementController(StatementService service, com.waylo.packagebookingservice.service.AccountingSendService accounting) {
        this.service = service;
        this.accounting = accounting;
    }

    /** COMPANY-CUSTOMERS-CONTRACT 3.4 "Muhasebeye gönder": no body, the stored address only, 5 a day. */
    @PostMapping("/api/orders/{id}/send-to-accounting")
    public ResponseEntity<ApiResponse<com.waylo.packagebookingservice.service.AccountingSendService.SendResult>> sendToAccounting(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId, @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(accounting.send(userId, id)));
    }

    public record CostCode(String costCode) {}

    @GetMapping("/api/orders/me/statement")
    public ResponseEntity<?> statement(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                       @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                       @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                       @RequestParam(required = false) String by,
                                       @RequestParam(required = false) String format) {
        StatementService.Statement s = service.statement(userId, from, to, by);
        if (!"csv".equalsIgnoreCase(format)) return ResponseEntity.ok(ApiResponse.of(s));
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"waylo-dokum-" + from + "-" + to + ".csv\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header("X-Content-Type-Options", "nosniff")
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .body(service.csv(s));
    }

    @GetMapping("/api/orders/{id}/cost-code")
    public ResponseEntity<ApiResponse<CostCode>> getCostCode(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                             @PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(new CostCode(service.costCode(userId, id))));
    }

    @PutMapping("/api/orders/{id}/cost-code")
    public ResponseEntity<ApiResponse<CostCode>> putCostCode(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                             @PathVariable UUID id, @RequestBody(required = false) CostCode body) {
        return ResponseEntity.ok(ApiResponse.of(new CostCode(service.setCostCode(userId, id, body == null ? null : body.costCode()))));
    }
}
