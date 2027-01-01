package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.service.MonthEndService;
import com.waylo.paymentservice.service.PayoutAccess;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

/** D136 "Ay sonu" (MONTH-END-CONTRACT.md): statement per company and month, one company by item, who waits for money. ADMIN, read only. */
@RestController
@RequestMapping("/api/admin")
public class AdminMonthEndController {

    private final MonthEndService monthEnd;

    public AdminMonthEndController(MonthEndService monthEnd) {
        this.monthEnd = monthEnd;
    }

    @GetMapping("/month-end")
    public ResponseEntity<ApiResponse<MonthEndService.Statement>> statement(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam String month) {
        PayoutAccess.requireAdmin(userId, role);
        return ResponseEntity.ok(ApiResponse.of(monthEnd.statement(MonthEndService.month(month))));
    }

    @GetMapping("/month-end.csv")
    public ResponseEntity<byte[]> csv(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam String month) {
        PayoutAccess.requireAdmin(userId, role);
        YearMonth m = MonthEndService.month(month);
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", java.nio.charset.StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"ay-sonu-" + m + ".csv\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(MonthEndService.csv(monthEnd.statement(m)));
    }

    @GetMapping("/month-end/detail")
    public ResponseEntity<ApiResponse<MonthEndService.Detail>> detail(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam String month, @RequestParam UUID organizationId) {
        PayoutAccess.requireAdmin(userId, role);
        return ResponseEntity.ok(ApiResponse.of(monthEnd.detail(MonthEndService.month(month), organizationId)));
    }

    @GetMapping("/month-end/waiting")
    public ResponseEntity<ApiResponse<List<MonthEndService.Waiting>>> waiting(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role) {
        PayoutAccess.requireAdmin(userId, role);
        return ResponseEntity.ok(ApiResponse.of(monthEnd.waiting()));
    }
}
