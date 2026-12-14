package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.dto.CancellationDtos.CancellationResult;
import com.waylo.paymentservice.dto.CancellationDtos.PolicyRequest;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.RequestBody;
import com.waylo.paymentservice.dto.EscrowItemResponse;
import com.waylo.paymentservice.service.EscrowService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** Service-to-service only (X-Service-Token enforced by service-auth-common ServiceAuthFilter, never routed by the gateway). */
@RestController
@RequestMapping("/internal/escrow-items")
public class InternalEscrowController {

    private final EscrowService escrowService;

    public InternalEscrowController(EscrowService escrowService) {
        this.escrowService = escrowService;
    }

    @PostMapping("/{orderItemId}/release")
    public ResponseEntity<ApiResponse<EscrowItemResponse>> release(@PathVariable UUID orderItemId) {
        return ResponseEntity.ok(ApiResponse.of(escrowService.release(orderItemId), "Escrow item released"));
    }

    @PostMapping("/{orderItemId}/cancellation-preview")
    public ResponseEntity<ApiResponse<CancellationResult>> preview(@PathVariable UUID orderItemId, @Valid @RequestBody PolicyRequest policy) {
        return ResponseEntity.ok(ApiResponse.of(escrowService.previewCancel(orderItemId, policy)));
    }

    @PostMapping("/{orderItemId}/cancel")
    public ResponseEntity<ApiResponse<CancellationResult>> cancel(@PathVariable UUID orderItemId, @Valid @RequestBody PolicyRequest policy) {
        return ResponseEntity.ok(ApiResponse.of(escrowService.cancel(orderItemId, policy), "Escrow item cancelled per policy"));
    }

    @PostMapping("/{orderItemId}/no-show")
    public ResponseEntity<ApiResponse<CancellationResult>> noShow(@PathVariable UUID orderItemId) {
        return ResponseEntity.ok(ApiResponse.of(escrowService.noShow(orderItemId), "No-show settled"));
    }

    @PostMapping("/{orderItemId}/refund")
    public ResponseEntity<ApiResponse<EscrowItemResponse>> refund(@PathVariable UUID orderItemId) {
        return ResponseEntity.ok(ApiResponse.of(escrowService.refund(orderItemId), "Escrow item refunded"));
    }

    /** fox 08.12: a late-issued DUFFEL ticket leaves escrow in one step to SUPPLIER_SETTLEMENT. Idempotent. */
    @PostMapping("/{orderItemId}/settle-ticketed")
    public ResponseEntity<ApiResponse<EscrowItemResponse>> settleTicketed(@PathVariable UUID orderItemId,
                                                                          @RequestBody(required = false) SettleTicketed body) {
        // SEAT-MAP-CONTRACT.md 6.3: refundAmount = TRY hold price of refused Duffel seats (optional)
        java.math.BigDecimal seat = body == null ? null : body.refundAmount();
        return ResponseEntity.ok(ApiResponse.of(seat == null ? escrowService.settleTicketed(orderItemId)
                : escrowService.settleTicketed(orderItemId, seat), "Escrow item settled to the paid supplier"));
    }

    public record SettleTicketed(java.math.BigDecimal refundAmount) {}

    public record SettledRefundRequest(@jakarta.validation.constraints.NotNull
                                       @jakarta.validation.constraints.DecimalMin("0.00") java.math.BigDecimal amount) {}

    /** DUFFEL-ADAPTER-CONTRACT.md 3.5 and 4: customer refund of a cancelled ticket from SUPPLIER_SETTLEMENT. Idempotent. */
    @PostMapping("/{orderItemId}/settled-refund")
    public ResponseEntity<ApiResponse<java.math.BigDecimal>> settledRefund(@PathVariable UUID orderItemId,
                                                                           @Valid @RequestBody SettledRefundRequest r) {
        return ResponseEntity.ok(ApiResponse.of(escrowService.refundSettled(orderItemId, r.amount()), "Settled item refunded"));
    }
}
