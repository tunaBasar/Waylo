package com.waylo.crmservice.dto;

import com.waylo.crmservice.domain.SupportCase;
import com.waylo.crmservice.domain.SupportMessage;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class SupportDtos {
    private SupportDtos() {}

    /** Either orderId (then orderItemId is optional) or topic; topic DATE_CHANGE comes with orderId. Else 400 (service). */
    public record OpenCaseRequest(UUID orderId, UUID orderItemId,
                                  @NotBlank @Size(max = 150) String subject,
                                  @NotBlank @Size(max = 4000) String message,
                                  SupportCase.Topic topic) {
        public OpenCaseRequest(UUID orderId, UUID orderItemId, String subject, String message) {
            this(orderId, orderItemId, subject, message, null);
        }
    }

    /** internal: admin only, a Waylo-only remark. photoIds: partner only, photos uploaded to the case before. */
    public record MessageRequest(@NotBlank @Size(max = 4000) String body, Boolean internal, @Size(max = 6) List<UUID> photoIds) {
        public MessageRequest(String body) { this(body, null, null); }
    }

    /** D134 outcome of a dispute: information only. amount is the agreed amount (null for none). */
    public record OutcomeRequest(@NotNull SupportCase.Outcome outcome, @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal amount,
                                 @Size(min = 3, max = 3) String currency, @NotBlank @Size(min = 5, max = 1000) String reason) {}

    public record PhotoResponse(UUID id, String fileName, String contentType, long sizeBytes) {}

    public record MessageResponse(UUID id, SupportMessage.Role authorRole, UUID authorUserId, String body, Instant createdAt,
                                  SupportMessage.Kind kind, boolean internal, List<UUID> photoIds) {
        public static MessageResponse of(SupportMessage m) { return of(m, List.of()); }

        public static MessageResponse of(SupportMessage m, List<UUID> photoIds) {
            return new MessageResponse(m.getId(), m.getAuthorRole(), m.getAuthorUserId(), m.getBody(), m.getCreatedAt(),
                    m.getKind(), m.isInternal(), photoIds == null ? List.of() : photoIds);
        }
    }

    /** D134: the outcome shown to everybody. */
    public record OutcomeResponse(SupportCase.Outcome outcome, BigDecimal amount, String currency, String reason, Instant decidedAt) {
        static OutcomeResponse of(SupportCase c) {
            return c.getOutcome() == null ? null
                    : new OutcomeResponse(c.getOutcome(), c.getOutcomeAmount(), c.getOutcomeCurrency(), c.getOutcomeReason(), c.getOutcomeAt());
        }
    }

    /** D134 "Bekleyen işler": open car return disputes older than the limit. */
    public record WaitingDisputes(int count, Instant oldestCreatedAt, List<UUID> caseIds) {}

    /** messages is null in list views. */
    public record CaseResponse(UUID id, UUID customerId, UUID orderId, UUID orderItemId, UUID supplierOrganizationId,
                               String subject, SupportCase.Status status, Instant createdAt, Instant updatedAt,
                               List<MessageResponse> messages, SupportCase.Topic topic,
                               Instant companyAskedAt, OutcomeResponse outcome,
                               /** V16: the customer wants contact only in writing. Null in list views. */
                               Boolean customerWrittenOnly) {
        public CaseResponse withCustomerWrittenOnly(Boolean v) {
            return new CaseResponse(id, customerId, orderId, orderItemId, supplierOrganizationId, subject, status, createdAt,
                    updatedAt, messages, topic, companyAskedAt, outcome, v);
        }

        public static CaseResponse of(SupportCase c, List<SupportMessage> messages) {
            return of(c, messages, java.util.Map.of());
        }

        /** photoIds: photo ids per message id (D134). */
        public static CaseResponse of(SupportCase c, List<SupportMessage> messages, java.util.Map<UUID, List<UUID>> photoIds) {
            return new CaseResponse(c.getId(), c.getCustomerId(), c.getOrderId(), c.getOrderItemId(), c.getSupplierOrganizationId(),
                    c.getSubject(), c.getStatus(), c.getCreatedAt(), c.getUpdatedAt(),
                    messages == null ? null : messages.stream().map(m -> MessageResponse.of(m, photoIds.get(m.getId()))).toList(),
                    c.getTopic(), c.getCompanyAskedAt(), OutcomeResponse.of(c), null);
        }
    }

    /** Honest channel capability (RM-36 / RM-06): no live chat, no channels and no hours until the operations playbook is decided. */
    public record Capabilities(boolean liveChat, List<String> channels, String hours, boolean decisionPending) {
        public static Capabilities current() {
            return new Capabilities(false, List.of(), null, true);
        }
    }
}
