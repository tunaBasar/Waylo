package com.waylo.paymentservice.controller;

import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
import com.waylo.paymentservice.domain.PaymentReconciliation;
import com.waylo.paymentservice.domain.ReconciliationStatus;
import com.waylo.paymentservice.dto.ApiResponse;
import com.waylo.paymentservice.exception.AccessDeniedException;
import com.waylo.paymentservice.exception.AuthenticationRequiredException;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import com.waylo.paymentservice.repository.PaymentReconciliationRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * IYZICO-CONTRACT.md 5: admin "Ödemeler" reconciliation queue: PROCESSING intents (provider review, with the iyzico fee),
 * MANUAL_REVIEW decisions and released items whose refund iyzico refused ("İade iyzico panelinden yapılmalı").
 */
@RestController
public class AdminPaymentQueueController {

    private final PaymentIntentRepository intents;
    private final PaymentReconciliationRepository reconciliations;
    private final EscrowItemRepository escrowItems;

    public AdminPaymentQueueController(PaymentIntentRepository intents, PaymentReconciliationRepository reconciliations,
                                       EscrowItemRepository escrowItems) {
        this.intents = intents;
        this.reconciliations = reconciliations;
        this.escrowItems = escrowItems;
    }

    public record ProcessingIntent(UUID intentId, UUID orderId, BigDecimal amount, String currency, String provider,
                                   BigDecimal providerFee, Instant createdAt, Instant updatedAt) {
        static ProcessingIntent from(PaymentIntent p) {
            return new ProcessingIntent(p.getId(), p.getOrderId(), p.getAmount(), p.getCurrency(), p.getProvider(),
                    p.getProviderFeeAmount(), p.getCreatedAt(), p.getUpdatedAt());
        }
    }

    public record ManualReview(UUID id, UUID intentId, UUID orderId, String status, String detail, Instant createdAt) {
        static ManualReview from(PaymentReconciliation r) {
            return new ManualReview(r.getId(), r.getPaymentIntentId(), r.getOrderId(), r.getStatus().name(), r.getDetail(),
                    r.getCreatedAt());
        }
    }

    /** detail is the screen text. */
    public record RefundNeedsAdmin(UUID orderItemId, UUID orderId, UUID intentId, BigDecimal amount, String currency,
                                   String detail, Instant createdAt) {
        static RefundNeedsAdmin from(EscrowItem e) {
            return new RefundNeedsAdmin(e.getOrderItemId(), e.getOrderId(), e.getPaymentIntentId(), e.getChargedAmount(),
                    e.getCurrency(), "İade iyzico panelinden yapılmalı", e.getReleasedAt());
        }
    }

    public record Queue(List<ProcessingIntent> processingIntents, List<ManualReview> manualReviews,
                        List<RefundNeedsAdmin> refundNeedsAdmin) {}

    @GetMapping("/api/admin/payments/reconciliation-queue")
    @Transactional(readOnly = true)
    public ResponseEntity<ApiResponse<Queue>> queue(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                    @RequestHeader(value = "X-User-Role", required = false) String role) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        if (!"ADMIN".equals(role)) throw new AccessDeniedException("Administrator role required");
        List<ProcessingIntent> processing = intents.findByStatusOrderByUpdatedAtAsc(PaymentIntentStatus.PROCESSING).stream()
                .map(ProcessingIntent::from).toList();
        List<ManualReview> reviews = reconciliations.searchOpen(ReconciliationStatus.MANUAL_REVIEW, PageRequest.of(0, 100))
                .getContent().stream().map(ManualReview::from).toList();
        List<RefundNeedsAdmin> refunds = escrowItems.findByRefundNeedsAdminTrueOrderByReleasedAtAsc().stream()
                .map(RefundNeedsAdmin::from).toList();
        return ResponseEntity.ok(ApiResponse.of(new Queue(processing, reviews, refunds)));
    }
}
