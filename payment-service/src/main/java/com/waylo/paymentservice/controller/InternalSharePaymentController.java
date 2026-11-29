package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.dto.ShareIntentDtos.ShareIntentRequest;
import com.waylo.paymentservice.dto.ShareIntentDtos.ShareIntentResponse;
import com.waylo.paymentservice.service.PaymentIntentService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * Split bill share intents (SPLIT-BILL-CONTRACT.md section 3). Service-to-service only (X-Service-Token, caller
 * package-booking-service, see waylo.service-auth.routes); never routed by the gateway.
 */
@RestController
@RequestMapping("/internal/payments/orders/{orderId}/share-intents")
public class InternalSharePaymentController {

    private final PaymentIntentService intentService;

    public InternalSharePaymentController(PaymentIntentService intentService) {
        this.intentService = intentService;
    }

    @PostMapping
    public ResponseEntity<ApiResponse<ShareIntentResponse>> create(@PathVariable UUID orderId,
                                                                   @Valid @RequestBody ShareIntentRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(intentService.createShareIntent(orderId, request), "Share payment intent ready"));
    }

    /** Split expired or cancelled before confirmation: every captured share is refunded in full. Idempotent. */
    @PostMapping("/refund")
    public ResponseEntity<ApiResponse<List<ShareIntentResponse>>> refund(@PathVariable UUID orderId) {
        return ResponseEntity.ok(ApiResponse.of(intentService.refundShareIntents(orderId), "Share payments refunded"));
    }
}
