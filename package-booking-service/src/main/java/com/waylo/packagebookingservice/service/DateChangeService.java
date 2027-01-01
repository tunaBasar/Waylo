package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.domain.DateChange;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.exception.SplitException;
import com.waylo.packagebookingservice.repository.DateChangeRepository;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.OrderSplitRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.EnumSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * CHANGE-DATE-CONTRACT (D138) "Tarihi değiştir": a new booking paid as today, then the free cancellation of the old item with
 * the existing item cancel and its refund. No new money rule, nothing automatic: every step is a press of the customer.
 * The refund shown before a step is the payment-service escrow preview with the item's policy, the same preview the item
 * cancel uses.
 */
@Service
public class DateChangeService {

    static final Set<OrderItemVertical> CHANGEABLE = EnumSet.of(OrderItemVertical.HOTEL, OrderItemVertical.CAR, OrderItemVertical.BUS);

    private final OrderRepository orders;
    private final OrderItemRepository items;
    private final OrderSplitRepository splits;
    private final DateChangeRepository changes;
    private final PaymentEscrowClient escrow;
    private final OrderService orderService;
    private final Clock clock;
    private com.waylo.packagebookingservice.specialrequest.SpecialRequestService specialRequests;

    /** D138: optional so the unit tests keep their constructor. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void setSpecialRequests(com.waylo.packagebookingservice.specialrequest.SpecialRequestService s) { this.specialRequests = s; }

    public DateChangeService(OrderRepository orders, OrderItemRepository items, OrderSplitRepository splits, DateChangeRepository changes,
                             PaymentEscrowClient escrow, OrderService orderService, Clock clock) {
        this.orders = orders;
        this.items = items;
        this.splits = splits;
        this.changes = changes;
        this.escrow = escrow;
        this.orderService = orderService;
        this.clock = clock;
    }

    /**
     * reason: null when "Tarihi değiştir" may start; else FLIGHT_OR_TOUR, SPLIT, NOT_PAID, CANCELLED, STARTED, NOT_CANCELLABLE or
     * COST (the cancel keeps money: refund below charged, or no refund). freeUntil: the last moment of free cancellation.
     */
    public record Options(UUID orderId, UUID itemId, String vertical, boolean eligible, String reason, BigDecimal charged,
                          BigDecimal refund, String outcome, Instant serviceStart, Instant freeUntil, String promoCode,
                          UUID openChangeId) {}

    public record ChangeView(UUID id, UUID oldOrderId, UUID oldItemId, UUID newOrderId, String status, boolean newOrderPaid,
                             Instant createdAt) {}

    @Transactional(readOnly = true)
    public Options options(UUID userId, UUID orderId, UUID itemId) {
        Order order = ownOrder(userId, orderId);
        OrderItem item = items.findById(itemId).filter(i -> orderId.equals(i.getOrderId()))
                .orElseThrow(() -> new ResourceNotFoundException("OrderItem", "id", itemId));
        Instant now = clock.instant();
        Instant start = CancellationPolicyResolver.serviceStart(item);
        Instant freeUntil = start == null || item.getCancelFreeHoursBefore() == null ? null : start.minusSeconds(item.getCancelFreeHoursBefore() * 3600L);
        UUID open = changes.findFirstByOldItemIdAndStatus(itemId, DateChange.Status.STARTED).map(DateChange::getId).orElse(null);
        String reason = null;
        BigDecimal charged = null, refund = null;
        String outcome = null;
        if (!CHANGEABLE.contains(item.getVertical())) reason = "FLIGHT_OR_TOUR";
        else if (splits.existsById(orderId)) reason = "SPLIT";
        else if (order.getStatus() != OrderStatus.CONFIRMED) reason = order.getStatus() == OrderStatus.CANCELLED ? "CANCELLED" : "NOT_PAID";
        else if (item.getCancelOutcome() != null) reason = "CANCELLED";
        else if ((start != null && !start.isAfter(now)) || item.getPickedUpAt() != null) reason = "STARTED";
        else {
            PaymentEscrowClient.CancellationDto p = preview(item);
            if (p == null || !p.cancellable()) reason = "NOT_CANCELLABLE";
            else {
                charged = p.chargedAmount();
                refund = "REFUND".equals(p.outcome()) && p.refundAmount() != null ? p.refundAmount() : BigDecimal.ZERO.setScale(2);
                outcome = p.outcome();
                if (!"REFUND".equals(p.outcome()) || (charged != null && refund.compareTo(charged) < 0)) reason = "COST";
            }
        }
        return new Options(orderId, itemId, item.getVertical().name(), reason == null, reason, charged, refund, outcome, start, freeUntil,
                item.getPromoCode(), open);
    }

    /** Links the new order (same customer, vertical and product) to the old item. The old item is not touched. */
    @Transactional
    public ChangeView start(UUID userId, UUID orderId, UUID itemId, UUID newOrderId) {
        Options o = options(userId, orderId, itemId);
        if (!o.eligible()) throw new SplitException(409, "DATE_CHANGE_NOT_AVAILABLE", reasonText(o.reason()));
        if (o.openChangeId() != null) throw new SplitException(409, "DATE_CHANGE_OPEN", "Bu kalem için başlatılmış bir tarih değişikliği var.");
        if (newOrderId == null || newOrderId.equals(orderId)) throw new SplitException(400, "VALIDATION_ERROR", "Yeni siparişi seçin.");
        Order fresh = orders.findById(newOrderId).filter(n -> userId.equals(n.getCustomerId()))
                .orElseThrow(() -> new ResourceNotFoundException("Order", "id", newOrderId));
        if (fresh.getStatus() != OrderStatus.PENDING && fresh.getStatus() != OrderStatus.CONFIRMED) {
            throw new SplitException(409, "DATE_CHANGE_NEW_ORDER", "Yeni sipariş ödenebilir ya da ödenmiş olmalı.");
        }
        if (changes.existsByNewOrderId(newOrderId)) throw new SplitException(409, "DATE_CHANGE_NEW_ORDER", "Bu sipariş başka bir tarih değişikliğine bağlı.");
        OrderItem old = items.findById(itemId).orElseThrow();
        OrderItem match = items.findByOrderId(newOrderId).stream().filter(n -> sameProduct(old, n)).findFirst().orElse(null);
        if (match == null) {
            throw new SplitException(409, "DATE_CHANGE_NEW_ORDER", "Yeni sipariş aynı otel, araç firması ya da otobüs firmasından olmalı.");
        }
        DateChange c = changes.save(new DateChange(userId, orderId, itemId, newOrderId, clock.instant()));
        if (specialRequests != null) specialRequests.carryOver(itemId, match, fresh.getStatus());
        return view(c);
    }

    /** Hotel: the same hotel (seller organization); car: the same company; bus: the same company. */
    static boolean sameProduct(OrderItem old, OrderItem n) {
        return old.getVertical() == n.getVertical() && old.getSupplierOrganizationId() != null
                && Objects.equals(old.getSupplierOrganizationId(), n.getSupplierOrganizationId());
    }

    @Transactional
    public List<ChangeView> open(UUID userId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        Instant now = clock.instant();
        return changes.findByCustomerIdAndStatusOrderByCreatedAtDesc(userId, DateChange.Status.STARTED).stream().filter(c -> {
            OrderStatus s = orders.findById(c.getNewOrderId()).map(Order::getStatus).orElse(OrderStatus.CANCELLED);
            if (s == OrderStatus.PENDING || s == OrderStatus.CONFIRMED) return true;
            c.to(DateChange.Status.ABANDONED, now); // the new order ran out or was cancelled unpaid: nothing else changes
            changes.save(c);
            return false;
        }).map(this::view).toList();
    }

    /**
     * Cancels the old item once the new order is paid. Free now: cancel. A cost now (the deadline passed): only with the exact
     * refund the customer saw; a different fresh refund answers 409 and nothing is cancelled. A cancelled item returns DONE.
     */
    @Transactional
    public ChangeView complete(UUID userId, UUID changeId, BigDecimal seenRefund) {
        DateChange c = own(userId, changeId);
        if (c.getStatus() == DateChange.Status.DONE) return view(c);
        if (c.getStatus() != DateChange.Status.STARTED) throw new SplitException(409, "DATE_CHANGE_CLOSED", "Bu tarih değişikliği kapandı.");
        Order fresh = orders.findById(c.getNewOrderId()).orElseThrow(() -> new ResourceNotFoundException("Order", "id", c.getNewOrderId()));
        if (fresh.getStatus() != OrderStatus.CONFIRMED) {
            throw new SplitException(409, "DATE_CHANGE_NOT_PAID", "Önce yeni rezervasyonu ödeyin. Eski rezervasyonunuz hâlâ geçerli.");
        }
        OrderItem old = items.findById(c.getOldItemId()).orElseThrow(() -> new ResourceNotFoundException("OrderItem", "id", c.getOldItemId()));
        Instant now = clock.instant();
        if (old.getCancelOutcome() != null) {
            c.to(DateChange.Status.DONE, now);
            return view(changes.save(c));
        }
        Options o = options(userId, c.getOldOrderId(), c.getOldItemId());
        if (!o.eligible()) {
            boolean costOnly = "COST".equals(o.reason());
            if (!costOnly) throw new SplitException(409, "DATE_CHANGE_NOT_AVAILABLE", reasonText(o.reason()));
            if (seenRefund == null || o.refund() == null || seenRefund.compareTo(o.refund()) != 0) {
                throw new SplitException(409, "DATE_CHANGE_COST_CHANGED", "Eski rezervasyonun iptali artık ücretli. İade tutarı: "
                        + o.refund().toPlainString() + " TL. Tutarı görüp yeniden onaylayın ya da ikisini de tutun.");
            }
        }
        orderService.itemCancel(userId, c.getOldOrderId(), c.getOldItemId());
        c.to(DateChange.Status.DONE, now);
        return view(changes.save(c));
    }

    /** "İkisini de tut": nothing is cancelled, the change is closed. */
    @Transactional
    public ChangeView keep(UUID userId, UUID changeId) {
        DateChange c = own(userId, changeId);
        if (c.getStatus() == DateChange.Status.STARTED) {
            c.to(DateChange.Status.KEPT, clock.instant());
            changes.save(c);
        }
        return view(c);
    }

    static String reasonText(String reason) {
        return switch (reason == null ? "" : reason) {
            case "FLIGHT_OR_TOUR" -> "Uçuş ve turlarda tarih değiştirilemez. Destek talebi açın.";
            case "SPLIT" -> "Bölüşülen siparişte tarih değişikliği için destek talebi açın.";
            case "STARTED" -> "Hizmet başladığı için tarih değiştirilemez.";
            case "CANCELLED" -> "Bu kalem iptal edildi.";
            case "COST" -> "Bu kalemin iptali şu an ücretli. Tarih değişikliği için destek talebi açın.";
            default -> "Bu kalemde tarih şu an değiştirilemez.";
        };
    }

    private PaymentEscrowClient.CancellationDto preview(OrderItem item) {
        try {
            var env = escrow.preview(item.getId(), new PaymentEscrowClient.PolicyDto(item.getCancellationPolicy(), item.getCancelFreeHoursBefore(),
                    CancellationPolicyResolver.serviceStart(item)));
            return env == null ? null : env.data();
        } catch (RuntimeException e) {
            return null;
        }
    }

    private ChangeView view(DateChange c) {
        boolean paid = orders.findById(c.getNewOrderId()).map(o -> o.getStatus() == OrderStatus.CONFIRMED).orElse(false);
        return new ChangeView(c.getId(), c.getOldOrderId(), c.getOldItemId(), c.getNewOrderId(), c.getStatus().name(), paid, c.getCreatedAt());
    }

    private DateChange own(UUID userId, UUID id) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        return changes.findById(id).filter(c -> userId.equals(c.getCustomerId()))
                .orElseThrow(() -> new ResourceNotFoundException("DateChange", "id", id));
    }

    private Order ownOrder(UUID userId, UUID orderId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        return orders.findById(orderId).filter(o -> userId.equals(o.getCustomerId()))
                .orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
    }
}
