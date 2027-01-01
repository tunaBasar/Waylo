package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderLegalAcceptance;
import com.waylo.packagebookingservice.domain.OrderSplitShare;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderLegalAcceptanceRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.OrderSplitShareRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * DECISIONS-3112 6.4 (LEGAL-DRAFTS-CONTRACT section 4): stores the acceptance of the pre-information form and the distance sales
 * contract. The whole order is accepted by its owner (shareId null); a split share by a member of the split who pays it.
 * {@code waylo.legal.require-acceptance} (default false while the texts are drafts) makes the share payment refuse without one;
 * the clients always ask regardless.
 * Which documents were accepted is decided here from the order's items, not by the client: "OBF" (pre-information form) and
 * "MSS" (distance sales contract) for hotel, flight, bus and car items, "PT" (package tour information form and contract,
 * Paket Tur Sözleşmeleri Yönetmeliği) for a tour. They are stored after the text version: "taslak-2027-01-01-1|OBF+MSS+PT".
 */
@Service
public class LegalAcceptanceService {

    public static final String REQUIRED_CODE = "LEGAL_ACCEPTANCE_REQUIRED";
    private static final Set<String> CHANNELS = Set.of("WEB", "APP");

    public record AcceptRequest(String documentVersion, String channel, UUID shareId) {}

    public record AcceptanceResponse(UUID id, UUID orderId, UUID shareId, UUID userId, String documentVersion, String channel,
                                     java.time.Instant acceptedAt, List<String> documents) {
        static AcceptanceResponse from(OrderLegalAcceptance a) {
            String v = a.getDocumentVersion();
            int bar = v.indexOf('|');
            List<String> docs = bar < 0 ? List.of("OBF", "MSS") : List.of(v.substring(bar + 1).split("\\+"));
            return new AcceptanceResponse(a.getId(), a.getOrderId(), a.getShareId(), a.getUserId(), v, a.getChannel(),
                    a.getAcceptedAt(), docs);
        }
    }

    /** The documents the items need: OBF+MSS for every non-tour item, PT for a tour; both for a mixed order. */
    static String documentsOf(List<OrderItem> items) {
        boolean tour = items.stream().anyMatch(i -> i.getVertical() == OrderItemVertical.TOUR);
        boolean other = items.isEmpty() || items.stream().anyMatch(i -> i.getVertical() != OrderItemVertical.TOUR);
        return (other ? "OBF+MSS" : "") + (other && tour ? "+" : "") + (tour ? "PT" : "");
    }

    private final OrderLegalAcceptanceRepository repository;
    private final OrderRepository orderRepository;
    private final OrderSplitShareRepository shareRepository;
    private final OrderItemRepository itemRepository;
    private final Clock clock;
    private final boolean required;

    public LegalAcceptanceService(OrderLegalAcceptanceRepository repository, OrderRepository orderRepository,
                                  OrderSplitShareRepository shareRepository, OrderItemRepository itemRepository, Clock businessClock,
                                  @Value("${waylo.legal.require-acceptance:${WAYLO_LEGAL_REQUIRE_ACCEPTANCE:false}}") boolean required) {
        this.repository = repository;
        this.orderRepository = orderRepository;
        this.shareRepository = shareRepository;
        this.itemRepository = itemRepository;
        this.clock = businessClock;
        this.required = required;
    }

    /** Idempotent: the same order, user, share and version returns the stored row. */
    @Transactional
    public AcceptanceResponse accept(UUID userId, UUID orderId, AcceptRequest req) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        String version = req == null || req.documentVersion() == null ? "" : req.documentVersion().trim();
        String channel = req == null || req.channel() == null ? "" : req.channel().trim().toUpperCase(java.util.Locale.ROOT);
        if (version.isEmpty() || version.length() > 48 || version.contains("|")) throw new BusinessRuleException("DOCUMENT_VERSION_INVALID", "documentVersion is required");
        if (!CHANNELS.contains(channel)) throw new BusinessRuleException("CHANNEL_INVALID", "channel must be WEB or APP");
        UUID shareId = req.shareId();
        authorize(userId, orderId, shareId);
        version = version + "|" + documentsOf(itemRepository.findByOrderId(orderId));
        Optional<OrderLegalAcceptance> existing = find(orderId, userId, shareId, version);
        // i3: a tick again after an untick counts from now (the V34 row stays as the evidence of the first acceptance)
        if (Boolean.FALSE.equals(latest(orderId, userId, shareId)) && !settled(orderId, shareId)) {
            repository.recordChange(UUID.randomUUID(), orderId, shareId, userId, true, channel, clock.instant());
        }
        if (existing.isPresent()) return AcceptanceResponse.from(existing.get());
        OrderLegalAcceptance a = new OrderLegalAcceptance();
        a.setOrderId(orderId);
        a.setShareId(shareId);
        a.setUserId(userId);
        a.setDocumentVersion(version);
        a.setChannel(channel);
        a.setAcceptedAt(clock.instant());
        return AcceptanceResponse.from(repository.saveAndFlush(a));
    }

    @Transactional(readOnly = true)
    public List<AcceptanceResponse> mine(UUID userId, UUID orderId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        return repository.findByOrderIdAndUserIdOrderByAcceptedAtAsc(orderId, userId).stream().map(AcceptanceResponse::from).toList();
    }

    /**
     * i3 (01.01.2027): the customer unticked the box. The acceptance stops counting until he ticks it again; nothing is
     * deleted, the untick is one more row (V44). Idempotent, and a no-op without an acceptance.
     */
    @Transactional
    public void withdraw(UUID userId, UUID orderId, UUID shareId, String channel) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        String ch = channel == null ? "WEB" : channel.trim().toUpperCase(java.util.Locale.ROOT);
        if (!CHANNELS.contains(ch)) throw new BusinessRuleException("CHANNEL_INVALID", "channel must be WEB or APP");
        authorize(userId, orderId, shareId);
        if (!hasAccepted(userId, orderId, shareId)) return;
        if (settled(orderId, shareId)) {
            throw new com.waylo.packagebookingservice.exception.CheckinStateException("ACCEPTANCE_LOCKED",
                    org.springframework.http.HttpStatus.CONFLICT, "The order is paid, cancelled or refunded; its acceptance cannot be withdrawn");
        }
        repository.recordChange(UUID.randomUUID(), orderId, shareId, userId, false, ch, clock.instant());
    }

    /**
     * hog 01.01.2027: after the payment (or a cancel or refund) the acceptance belongs to that payment and stays as it was:
     * no untick, no tick change row. The order decides for the whole order, the share's own status for a share.
     */
    private boolean settled(UUID orderId, UUID shareId) {
        if (shareId != null) {
            var share = shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId).stream().filter(s -> s.getId().equals(shareId)).findFirst();
            if (share.isPresent() && (share.get().getStatus() == com.waylo.packagebookingservice.domain.SplitShareStatus.PAID
                    || share.get().getStatus() == com.waylo.packagebookingservice.domain.SplitShareStatus.REFUNDED)) return true;
        }
        return orderRepository.findById(orderId).map(o -> o.getStatus() != null
                && o.getStatus() != com.waylo.packagebookingservice.domain.OrderStatus.PENDING).orElse(false);
    }

    private Boolean latest(UUID orderId, UUID userId, UUID shareId) {
        List<Boolean> l = repository.latestChange(orderId, userId, shareId);
        return l == null || l.isEmpty() ? null : l.get(0);
    }

    /** True when the user accepted this order (shareId null) or this share, any version, and did not untick it since. */
    @Transactional(readOnly = true)
    public boolean hasAccepted(UUID userId, UUID orderId, UUID shareId) {
        if (userId == null) return false;
        boolean stored = repository.findByOrderIdAndUserIdOrderByAcceptedAtAsc(orderId, userId).stream()
                .anyMatch(a -> java.util.Objects.equals(a.getShareId(), shareId));
        return stored && !Boolean.FALSE.equals(latest(orderId, userId, shareId));
    }

    /** The server check, only when waylo.legal.require-acceptance is true. */
    public void requireIfEnabled(UUID userId, UUID orderId, UUID shareId) {
        if (required && !hasAccepted(userId, orderId, shareId)) {
            throw new BusinessRuleException(REQUIRED_CODE, "The pre-information form and the distance sales contract must be accepted before paying");
        }
    }

    public boolean isRequired() { return required; }

    private Optional<OrderLegalAcceptance> find(UUID orderId, UUID userId, UUID shareId, String version) {
        return repository.findByOrderIdAndUserIdOrderByAcceptedAtAsc(orderId, userId).stream()
                .filter(a -> java.util.Objects.equals(a.getShareId(), shareId) && a.getDocumentVersion().equals(version))
                .findFirst();
    }

    private void authorize(UUID userId, UUID orderId, UUID shareId) {
        Order order = orderRepository.findById(orderId).orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
        if (shareId == null) {
            if (!userId.equals(order.getCustomerId())) throw new AccessDeniedException("Not the owner of this order");
            return;
        }
        List<OrderSplitShare> shares = shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId);
        if (shares.stream().noneMatch(s -> s.getId().equals(shareId))) throw new ResourceNotFoundException("Share", "id", shareId);
        boolean member = userId.equals(order.getCustomerId()) || shares.stream().anyMatch(s -> userId.equals(s.getParticipantId()));
        if (!member) throw new AccessDeniedException("Not a member of this split");
    }
}
