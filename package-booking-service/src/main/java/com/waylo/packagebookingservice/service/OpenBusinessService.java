package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderSplit;
import com.waylo.packagebookingservice.domain.OrderSplitShare;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.domain.SplitShareStatus;
import com.waylo.packagebookingservice.domain.SplitStatus;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.OrderSplitRepository;
import com.waylo.packagebookingservice.repository.OrderSplitShareRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * D144 1: the open business of a user before the account is closed. auth-service asks (service token) and refuses the
 * closing while anything blocks. Blocking: a paid order with a service still ahead, a paid share of a split that is still
 * open. Not blocking: unpaid orders (cancelled at the closing) and split invitations not paid (declined at the closing).
 */
@Service
public class OpenBusinessService {

    private static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");

    private final OrderRepository orders;
    private final OrderItemRepository items;
    private final OrderSplitRepository splits;
    private final OrderSplitShareRepository shares;
    private final OrderService orderService;
    private final SplitService splitService;
    private final Clock clock;

    public OpenBusinessService(OrderRepository orders, OrderItemRepository items, OrderSplitRepository splits, OrderSplitShareRepository shares,
                               OrderService orderService, SplitService splitService, Clock clock) {
        this.orders = orders;
        this.items = items;
        this.splits = splits;
        this.shares = shares;
        this.orderService = orderService;
        this.splitService = splitService;
        this.clock = clock;
    }

    /** z6: freeCancelUntil, the earliest free cancellation deadline of its items (start minus their free hours), null without one. */
    public record OpenOrder(UUID orderId, String code, String status, BigDecimal totalAmount, String currency, Instant startsAt, List<String> items,
                            Instant freeCancelUntil) {}
    public record OpenShare(UUID orderId, UUID shareId, String role, String shareStatus) {}
    /** D144 (hog): a refund of the last REFUND_ON_ITS_WAY_DAYS days, still on its way to the card. Warns, never blocks. */
    public record RefundUnderway(UUID orderId, String code, BigDecimal amount, String currency, Instant refundedAt) {}
    public record OpenBusiness(boolean blocking, List<OpenOrder> paidFuture, List<OpenOrder> unpaid, List<OpenShare> splits,
                               List<RefundUnderway> refunds) {}

    /** Banks take some business days to show a refund on the card; two weeks covers it. */
    static final java.time.Duration REFUND_ON_ITS_WAY = java.time.Duration.ofDays(14);

    /** The first service moment of an item still to come, null when it is over, cancelled or has no date (then: ahead). */
    static Instant startOf(OrderItem i) {
        if (i.getPickupAt() != null) return i.getPickupAt().atZone(ISTANBUL).toInstant();
        if (i.getDepartureAt() != null) return i.getDepartureAt();
        if (i.getCheckIn() != null) return i.getCheckIn().atStartOfDay(ISTANBUL).toInstant();
        return null;
    }

    /** Still ahead: not cancelled and the end (or the start without an end) is after now; an item without any date counts as ahead. */
    static boolean ahead(OrderItem i, Instant now) {
        if (i.getCancelOutcome() != null) return false;
        Instant end = i.getReturnAt() != null ? i.getReturnAt().atZone(ISTANBUL).toInstant()
                : i.getArrivalAt() != null ? i.getArrivalAt()
                : i.getCheckOut() != null ? i.getCheckOut().atStartOfDay(ISTANBUL).toInstant()
                : startOf(i);
        return end == null || end.isAfter(now);
    }

    static Instant freeCancelUntil(List<OrderItem> its) {
        return its.stream().filter(i -> i.getCancelOutcome() == null && i.getCancelFreeHoursBefore() != null && startOf(i) != null)
                .map(i -> startOf(i).minus(java.time.Duration.ofHours(i.getCancelFreeHoursBefore())))
                .min(Comparator.naturalOrder()).orElse(null);
    }

    private static OpenOrder view(Order o, List<OrderItem> its, Instant startsAt) {
        return new OpenOrder(o.getId(), o.getId().toString().substring(0, 8), o.getStatus().name(), o.getTotalAmount(), o.getCurrency(), startsAt,
                its.stream().filter(i -> i.getCancelOutcome() == null).map(OrderItem::getDescription).filter(Objects::nonNull).toList(),
                freeCancelUntil(its));
    }

    @Transactional(readOnly = true)
    public OpenBusiness of(UUID userId) {
        Instant now = clock.instant();
        List<Order> mine = orders.findByCustomerId(userId);
        List<OpenOrder> paidFuture = new ArrayList<>();
        List<OpenOrder> unpaid = new ArrayList<>();
        List<UUID> live = mine.stream().filter(o -> o.getStatus() == OrderStatus.PENDING || o.getStatus() == OrderStatus.CONFIRMED).map(Order::getId).toList();
        Map<UUID, List<OrderItem>> byOrder = live.isEmpty() ? Map.of() : items.findByOrderIdIn(live).stream().collect(Collectors.groupingBy(OrderItem::getOrderId));
        for (Order o : mine) {
            List<OrderItem> its = byOrder.getOrDefault(o.getId(), List.of());
            if (o.getStatus() == OrderStatus.PENDING) unpaid.add(view(o, its, its.stream().map(OpenBusinessService::startOf).filter(Objects::nonNull).min(Instant::compareTo).orElse(null)));
            if (o.getStatus() == OrderStatus.CONFIRMED && its.stream().anyMatch(i -> ahead(i, now))) {
                paidFuture.add(view(o, its, its.stream().filter(i -> ahead(i, now)).map(OpenBusinessService::startOf).filter(Objects::nonNull).min(Instant::compareTo).orElse(null)));
            }
        }
        List<OpenShare> open = new ArrayList<>();
        List<UUID> ids = mine.stream().map(Order::getId).toList();
        if (!ids.isEmpty()) {
            for (OrderSplit s : splits.findByOrderIdInAndStatus(ids, SplitStatus.OPEN)) open.add(new OpenShare(s.getOrderId(), null, "OWNER", "OPEN"));
        }
        List<OrderSplitShare> asPayer = shares.findByParticipantIdAndStatusIn(userId, List.of(SplitShareStatus.INVITED, SplitShareStatus.ACCEPTED, SplitShareStatus.PAID));
        if (!asPayer.isEmpty()) {
            Map<UUID, OrderSplit> openSplits = splits.findByOrderIdInAndStatus(asPayer.stream().map(OrderSplitShare::getOrderId).distinct().toList(), SplitStatus.OPEN)
                    .stream().collect(Collectors.toMap(OrderSplit::getOrderId, Function.identity(), (a, b) -> a));
            for (OrderSplitShare sh : asPayer) {
                if (openSplits.containsKey(sh.getOrderId()) && !userId.equals(openSplits.get(sh.getOrderId()).getOwnerId())) {
                    open.add(new OpenShare(sh.getOrderId(), sh.getId(), "PAYER", sh.getStatus().name()));
                }
            }
        }
        // a paid share inside a split that is not finished: the payer's money is still on its way
        boolean blocking = !paidFuture.isEmpty() || open.stream().anyMatch(s -> "PAYER".equals(s.role()) && "PAID".equals(s.shareStatus()));
        List<RefundUnderway> refunds = new ArrayList<>();
        if (!ids.isEmpty()) {
            Map<UUID, Order> byId = mine.stream().collect(Collectors.toMap(Order::getId, Function.identity()));
            Instant since = now.minus(REFUND_ON_ITS_WAY);
            for (OrderItem i : items.findByOrderIdIn(ids)) {
                if ("REFUND".equals(i.getCancelOutcome()) && i.getRefundAmount() != null && i.getRefundAmount().signum() > 0
                        && i.getCancelledAt() != null && i.getCancelledAt().isAfter(since)) {
                    Order o = byId.get(i.getOrderId());
                    refunds.add(new RefundUnderway(i.getOrderId(), i.getOrderId().toString().substring(0, 8), i.getRefundAmount(),
                            o == null ? "TRY" : o.getCurrency(), i.getCancelledAt()));
                }
            }
        }
        return new OpenBusiness(blocking, paidFuture, unpaid, open, refunds);
    }

    /**
     * At the closing (auth-service, after the password and the check): unpaid orders are cancelled as the customer would
     * (their holds and an open split go with them), unpaid split invitations are declined. Idempotent.
     */
    @Transactional
    public OpenBusiness closeUnpaid(UUID userId) {
        OpenBusiness now = of(userId);
        if (now.blocking()) return now;
        for (OpenOrder o : now.unpaid()) orderService.cancel(userId, o.orderId(), null);
        for (OpenShare s : now.splits()) {
            if ("PAYER".equals(s.role()) && ("INVITED".equals(s.shareStatus()) || "ACCEPTED".equals(s.shareStatus()))) splitService.decline(userId, s.orderId(), s.shareId());
        }
        return of(userId);
    }
}
