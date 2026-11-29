package com.waylo.packagebookingservice.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Request/response bodies of the split bill API (SPLIT-BILL-CONTRACT.md section 2). */
public final class SplitDtos {

    private SplitDtos() {}

    public record CreateSplitRequest(List<UUID> participantIds) {}

    public record ReassignRequest(UUID participantId) {}

    /** consentCode only when paying someone else's share. */
    public record PaymentIntentRequest(String consentCode) {}

    /** payment-service -> package-booking after a share intent was captured. */
    public record SharePaidRequest(UUID intentId, UUID payerId) {}

    public record ShareView(UUID shareId, UUID participantId, String displayName, BigDecimal amount, String currency,
                            String status, String paidByDisplayName, Instant paidAt) {}

    public record SplitResponse(UUID orderId, String status, UUID ownerId, String ownerDisplayName, Instant deadlineAt,
                                UUID myShareId, String currency, BigDecimal totalAmount, List<ShareView> shares) {}

    public record InvitationResponse(UUID orderId, String ownerDisplayName, List<String> items, BigDecimal totalAmount,
                                     String currency, UUID myShareId, BigDecimal myShareAmount, String myShareStatus,
                                     String status, Instant deadlineAt) {}

    public record ShareIntentResponse(UUID intentId, BigDecimal amount, String currency) {}

    /** The code itself is never returned: it goes only to the share's participant. */
    public record ConsentRequestResponse(UUID shareId, Instant expiresAt) {}
}
