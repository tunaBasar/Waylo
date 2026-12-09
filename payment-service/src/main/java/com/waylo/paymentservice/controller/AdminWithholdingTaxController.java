package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.service.PayoutAccess;
import com.waylo.paymentservice.service.WithholdingTaxService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.YearMonth;
import java.util.UUID;

/**
 * Admin "Stopaj raporu" (IYZICO-CONTRACT.md 9.1): released items of a month (Europe/Istanbul), per partner, for the muhtasar
 * ve prim hizmet beyannamesi. The full VKN/TCKN is only in these answers, never logged. ADMIN only.
 */
@RestController
@RequestMapping("/api/admin")
public class AdminWithholdingTaxController {

    private final WithholdingTaxService withholding;

    public AdminWithholdingTaxController(WithholdingTaxService withholding) {
        this.withholding = withholding;
    }

    @GetMapping("/withholding-tax")
    public ResponseEntity<ApiResponse<WithholdingTaxService.Report>> report(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam String month) {
        PayoutAccess.requireAdmin(userId, role);
        return ResponseEntity.ok(ApiResponse.of(withholding.report(WithholdingTaxService.month(month))));
    }

    @GetMapping("/withholding-tax.csv")
    public ResponseEntity<byte[]> csv(
            @RequestHeader(value = "X-User-Id", required = false) UUID userId,
            @RequestHeader(value = "X-User-Role", required = false) String role,
            @RequestParam String month) {
        PayoutAccess.requireAdmin(userId, role);
        YearMonth m = WithholdingTaxService.month(month);
        byte[] body = WithholdingTaxService.csv(withholding.report(m));
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", java.nio.charset.StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"stopaj-" + m + ".csv\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(body);
    }
}
