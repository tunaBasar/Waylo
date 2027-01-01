package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.BusHoldClient;
import com.waylo.packagebookingservice.client.CarHoldClient;
import com.waylo.packagebookingservice.client.CrmClient;
import com.waylo.packagebookingservice.client.FlightHoldClient;
import com.waylo.packagebookingservice.client.HotelHoldClient;
import com.waylo.packagebookingservice.client.PaymentShareClient;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderSplit;
import com.waylo.packagebookingservice.domain.OrderSplitShare;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.domain.SplitConsentCode;
import com.waylo.packagebookingservice.domain.SplitShareStatus;
import com.waylo.packagebookingservice.domain.SplitStatus;
import com.waylo.packagebookingservice.dto.SplitDtos.ConsentRequestResponse;
import com.waylo.packagebookingservice.dto.SplitDtos.InvitationResponse;
import com.waylo.packagebookingservice.dto.SplitDtos.ShareIntentResponse;
import com.waylo.packagebookingservice.dto.SplitDtos.ShareView;
import com.waylo.packagebookingservice.dto.SplitDtos.SplitResponse;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.event.SplitCompletedEvent;
import com.waylo.packagebookingservice.event.SplitConsentCodeEvent;
import com.waylo.packagebookingservice.event.SplitEvent;
import com.waylo.packagebookingservice.event.SplitExpiredEvent;
import com.waylo.packagebookingservice.event.SplitInvitedEvent;
import com.waylo.packagebookingservice.event.SplitShareDeclinedEvent;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.OrderExpiredException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.exception.SplitException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.OrderSplitRepository;
import com.waylo.packagebookingservice.repository.OrderSplitShareRepository;
import com.waylo.packagebookingservice.repository.SplitConsentCodeRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Split bill state machine (SPLIT-BILL-CONTRACT.md section 2). Every mutation locks the order_splits row, so a share
 * paid concurrently with another share or with the deadline expiry is serialized. Consent codes are never logged.
 */
@Service
@Transactional
public class SplitService {

    private static final Logger log = LoggerFactory.getLogger(SplitService.class);

    static final int MAX_PARTICIPANTS = 9;
    static final Duration CODE_TTL = Duration.ofMinutes(10);
    /** The split deadline ends this long before the first service starts (boarding, check-in, pickup, departure). */
    static final Duration BEFORE_SERVICE = Duration.ofHours(2);
    /** At least this much time must remain for the friends to pay, else the split is refused. */
    static final Duration MIN_SPLIT_TIME = Duration.ofHours(1);
    static final String SPLIT_TOO_LATE_TEXT = "Hizmet yakında başlıyor, arkadaşlarınızın ödemesi için yeterli süre kalmadı. Bu siparişi bölüşmeden ödeyin.";

    /** The earlier of the window's end and BEFORE_SERVICE before the earliest service start of the order's live items. */
    static Instant deadlineBeforeService(Instant windowEnd, List<OrderItem> items) {
        Instant out = windowEnd;
        for (OrderItem i : items) {
            if (i.getCancelOutcome() != null) continue;
            // D153: a hotel counts from 22:00 (Istanbul) of the check-in day, so a stay of tonight can still be split
            Instant start = i.getVertical() == com.waylo.packagebookingservice.domain.OrderItemVertical.HOTEL && i.getCheckIn() != null
                    ? i.getCheckIn().atTime(22, 0).atZone(java.time.ZoneId.of("Europe/Istanbul")).toInstant()
                    : CancellationPolicyResolver.serviceStart(i);
            if (start != null && start.minus(BEFORE_SERVICE).isBefore(out)) out = start.minus(BEFORE_SERVICE);
        }
        return out;
    }
    static final int CONSENT_REQUEST_LIMIT = 5;
    static final Duration CONSENT_REQUEST_WINDOW = Duration.ofHours(1);
    static final int MAX_CODE_ATTEMPTS = 5;
    private static final Set<SplitShareStatus> VISIBLE = Set.of(SplitShareStatus.ACCEPTED, SplitShareStatus.PAID);

    private final OrderRepository orderRepository;
    private final OrderItemRepository orderItemRepository;
    private final OrderSplitRepository splitRepository;
    private final OrderSplitShareRepository shareRepository;
    private final SplitConsentCodeRepository codeRepository;
    private final CrmClient crmClient;
    private final PaymentShareClient paymentShareClient;
    private final HotelHoldClient hotelHoldClient;
    private final CarHoldClient carHoldClient;
    private final BusHoldClient busHoldClient;
    private final FlightHoldClient flightHoldClient;
    private final OrderService orderService;
    private final OrderEventPublisher eventPublisher;
    private final Clock clock;
    private final Duration splitWindow;
    private final SecureRandom random = new SecureRandom();

    public SplitService(OrderRepository orderRepository, OrderItemRepository orderItemRepository,
                        OrderSplitRepository splitRepository, OrderSplitShareRepository shareRepository,
                        SplitConsentCodeRepository codeRepository, CrmClient crmClient,
                        PaymentShareClient paymentShareClient,
                        HotelHoldClient hotelHoldClient, CarHoldClient carHoldClient, BusHoldClient busHoldClient,
                        FlightHoldClient flightHoldClient, OrderService orderService, OrderEventPublisher eventPublisher,
                        Clock businessClock,
                        @org.springframework.beans.factory.annotation.Value("${waylo.split.deadline-minutes:1440}") long deadlineMinutes) {
        this.splitWindow = Duration.ofMinutes(deadlineMinutes);
        this.orderRepository = orderRepository;
        this.orderItemRepository = orderItemRepository;
        this.splitRepository = splitRepository;
        this.shareRepository = shareRepository;
        this.codeRepository = codeRepository;
        this.crmClient = crmClient;
        this.paymentShareClient = paymentShareClient;
        this.hotelHoldClient = hotelHoldClient;
        this.carHoldClient = carHoldClient;
        this.busHoldClient = busHoldClient;
        this.flightHoldClient = flightHoldClient;
        this.orderService = orderService;
        this.eventPublisher = eventPublisher;
        this.clock = businessClock;
    }

    // ---------------------------------------------------------------- money

    /** Equal shares rounded down to kuruş; index 0 is the owner and gets the remainder. Sum is exactly total. */
    static List<BigDecimal> equalShares(BigDecimal total, int people) {
        BigDecimal each = total.divide(BigDecimal.valueOf(people), 2, RoundingMode.DOWN);
        BigDecimal owner = total.subtract(each.multiply(BigDecimal.valueOf(people - 1))).setScale(2, RoundingMode.UNNECESSARY);
        List<BigDecimal> out = new ArrayList<>();
        out.add(owner);
        for (int i = 1; i < people; i++) out.add(each);
        return out;
    }

    /**
     * D145: shares by number of people. parts[0] is the owner. Each other share is total x parts / sum of parts rounded
     * down to the kuruş, the owner takes the rest, so the sum is exactly the total. With every part 1 this is
     * {@link #equalShares} to the kuruş.
     */
    static List<BigDecimal> weightedShares(BigDecimal total, List<Integer> parts) {
        int sum = parts.stream().mapToInt(Integer::intValue).sum();
        List<BigDecimal> out = new ArrayList<>();
        BigDecimal given = BigDecimal.ZERO;
        out.add(null);
        for (int i = 1; i < parts.size(); i++) {
            BigDecimal each = total.multiply(BigDecimal.valueOf(parts.get(i))).divide(BigDecimal.valueOf(sum), 2, RoundingMode.DOWN);
            out.add(each);
            given = given.add(each);
        }
        out.set(0, total.subtract(given).setScale(2, RoundingMode.UNNECESSARY));
        return out;
    }

    /**
     * D145: at most {@value #MAX_PARTS_SUM} people in all, so the smallest share stays at least a tenth of the total:
     * payment-service ShareAllocation relies on that (every share gets a part of every item and fee).
     */
    static final int MAX_PARTS_SUM = 10;

    static List<Integer> validParts(List<UUID> others, Integer ownerParts, Map<UUID, Integer> parts) {
        List<Integer> out = new ArrayList<>();
        out.add(ownerParts == null ? 1 : ownerParts);
        for (UUID id : others) out.add(parts == null || parts.get(id) == null ? 1 : parts.get(id));
        if (parts != null && !others.containsAll(parts.keySet())) {
            throw new BusinessRuleException("SPLIT_PARTS_INVALID", "Kişi sayısı yalnız bölüşülen arkadaşlar için girilebilir.");
        }
        if (out.stream().anyMatch(p -> p < 1 || p > 9)) {
            throw new BusinessRuleException("SPLIT_PARTS_INVALID", "Her kişi için 1 ile 9 arasında bir kişi sayısı girin.");
        }
        if (out.stream().mapToInt(Integer::intValue).sum() > MAX_PARTS_SUM) {
            throw new BusinessRuleException("SPLIT_PARTS_INVALID", "Bölüşmede en fazla " + MAX_PARTS_SUM + " kişi olabilir (kişi sayılarının toplamı).");
        }
        return out;
    }

    // ---------------------------------------------------------------- create

    public SplitResponse create(UUID userId, UUID orderId, List<UUID> participantIds) {
        return create(userId, orderId, participantIds, null, null);
    }

    /** D145: ownerParts and parts (friend -> people) are optional, every missing one is 1. */
    public SplitResponse create(UUID userId, UUID orderId, List<UUID> participantIds, Integer ownerParts, Map<UUID, Integer> parts) {
        requireIdentity(userId);
        Order order = orderRepository.findById(orderId).orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
        if (!order.getCustomerId().equals(userId)) throw new AccessDeniedException("Only the order owner can split it");
        List<UUID> others = validParticipants(userId, participantIds);
        List<Integer> weights = validParts(others, ownerParts, parts);
        Instant now = clock.instant();
        if (order.getStatus() == OrderStatus.EXPIRED) {
            throw notSplittable("HOLD_EXPIRED", "The holds of this order have expired");
        }
        if (order.getStatus() != OrderStatus.PENDING) {
            throw notSplittable("NOT_AWAITING_PAYMENT", "Only an unpaid order can be split");
        }
        if (order.getHoldExpiresAt() == null || !order.getHoldExpiresAt().isAfter(now)) {
            throw notSplittable("HOLD_EXPIRED", "The holds of this order have expired");
        }
        if (splitRepository.existsById(orderId)) throw new SplitException(409, "SPLIT_EXISTS", "Order is already split");
        if (openOrderLimit != null) openOrderLimit.checkSplit(userId); // before the holds are extended to the deadline
        // fox 08.12: a DUFFEL hold cannot wait for a split deadline and its money settles in one step
        if (orderItemRepository.findByOrderId(orderId).stream().anyMatch(i -> "DUFFEL".equals(i.getSupplier()))) {
            throw new SplitException(409, "SPLIT_NOT_AVAILABLE", "Bu siparişte bölüşerek ödeme şu an kullanılamıyor.");
        }
        // The window counts from the order (holds are created with it), so the extension always fits the verticals' cap.
        Instant deadline = order.getCreatedAt().plus(splitWindow);
        if (deadline.isBefore(now.plus(Duration.ofMinutes(1)))) {
            throw notSplittable("WINDOW_PASSED", "The split window of this order has already passed");
        }
        List<OrderItem> items = orderItemRepository.findByOrderId(orderId);
        // hog 01.01.2027 (#263613a4): the split must be paid before the first service starts (a bus at 08:00 next day had
        // a deadline of 13:48): the deadline ends BEFORE_SERVICE before the earliest start, and a split with less than
        // MIN_SPLIT_TIME left is refused with a sentence.
        Instant beforeService = deadlineBeforeService(deadline, items);
        if (beforeService.isBefore(deadline)) {
            if (beforeService.isBefore(now.plus(MIN_SPLIT_TIME))) throw new SplitException(409, "SPLIT_TOO_LATE", SPLIT_TOO_LATE_TEXT);
            deadline = beforeService;
        }
        requireFriends(userId, others);

        for (OrderItem item : items) {
            if (item.getFulfillmentRef() == null || item.getCancelOutcome() != null) continue;
            try {
                extendHold(item, deadline);
            } catch (RuntimeException e) {
                log.warn("Extending {} hold {} for split of order {} failed: {}", item.getVertical(), item.getFulfillmentRef(), orderId, e.getMessage());
                throw new SplitException(409, "SPLIT_HOLD_UNAVAILABLE", "An item of this order cannot be held until the split deadline");
            }
        }
        order.setHoldExpiresAt(deadline);
        orderRepository.save(order);

        OrderSplit split = new OrderSplit();
        split.setOrderId(orderId);
        split.setOwnerId(userId);
        split.setStatus(SplitStatus.OPEN);
        split.setDeadlineAt(deadline);
        split.setCreatedAt(now);
        splitRepository.save(split);

        List<BigDecimal> amounts = weightedShares(order.getTotalAmount(), weights);
        List<OrderSplitShare> shares = new ArrayList<>();
        shares.add(newShare(order, userId, amounts.get(0), SplitShareStatus.ACCEPTED, now, weights.get(0)));
        for (int i = 0; i < others.size(); i++) {
            shares.add(newShare(order, others.get(i), amounts.get(i + 1), SplitShareStatus.INVITED, now.plusNanos(i + 1L), weights.get(i + 1)));
        }
        shareRepository.saveAll(shares);

        Map<UUID, String> names = displayNames(withIds(userId, others));
        for (OrderSplitShare s : shares.subList(1, shares.size())) {
            eventPublisher.publishSplit(fill(new SplitInvitedEvent(), split, order, s.getParticipantId(), names, s));
        }
        log.info("Order {} split into {} shares, deadline {}", orderId, shares.size(), deadline);
        return view(split, order, shares, userId, names);
    }

    private OrderSplitShare newShare(Order order, UUID participant, BigDecimal amount, SplitShareStatus status, Instant now, int parts) {
        OrderSplitShare s = new OrderSplitShare();
        s.setParts((short) parts);
        s.setId(UUID.randomUUID());
        s.setOrderId(order.getId());
        s.setParticipantId(participant);
        s.setAmount(amount);
        s.setCurrency(order.getCurrency());
        s.setStatus(status);
        s.setCreatedAt(now);
        s.setUpdatedAt(now);
        return s;
    }

    private static List<UUID> validParticipants(UUID ownerId, List<UUID> ids) {
        if (ids == null || ids.isEmpty() || ids.size() > MAX_PARTICIPANTS || ids.stream().anyMatch(Objects::isNull)
                || new LinkedHashSet<>(ids).size() != ids.size() || ids.stream().anyMatch(ownerId::equals)) {
            throw new BusinessRuleException("SPLIT_PARTICIPANTS_INVALID",
                    "participantIds must be 1-" + MAX_PARTICIPANTS + " distinct friends, not the owner");
        }
        return List.copyOf(ids);
    }

    private void requireFriends(UUID userId, List<UUID> others) {
        CrmClient.FriendCheck check;
        try {
            var env = crmClient.checkFriends(userId, others.stream().map(UUID::toString).collect(Collectors.joining(",")));
            check = env == null ? null : env.data();
        } catch (RuntimeException e) {
            log.warn("Friend check failed: {}", e.getMessage());
            throw new SplitException(503, "FRIENDS_UNAVAILABLE", "Friend list could not be checked, try again");
        }
        if (check == null) throw new SplitException(503, "FRIENDS_UNAVAILABLE", "Friend list could not be checked, try again");
        if (!check.allFriends()) throw new BusinessRuleException("SPLIT_NOT_FRIENDS", "Every participant must be an accepted friend");
    }

    /** ORDER_NOT_SPLITTABLE with the reason in details (UX-FIXES-CONTRACT 6): HOLD_EXPIRED, NOT_AWAITING_PAYMENT, PAYMENT_STARTED, WINDOW_PASSED. */
    static BusinessRuleException notSplittable(String reason, String message) {
        return new BusinessRuleException("ORDER_NOT_SPLITTABLE", message, java.util.Map.of("reason", reason));
    }

    private void extendHold(OrderItem item, Instant until) {
        UUID holdId = item.getFulfillmentRef();
        switch (item.getVertical()) {
            case HOTEL -> hotelHoldClient.extend(holdId, new HotelHoldClient.ExtendRequest(until));
            case CAR -> carHoldClient.extend(holdId, new CarHoldClient.ExtendRequest(until));
            case BUS -> busHoldClient.extend(holdId, new BusHoldClient.ExtendRequest(until));
            case FLIGHT -> flightHoldClient.extend(holdId, new FlightHoldClient.ExtendRequest(until));
            case TOUR -> {
                if (tourHoldService == null) throw new IllegalStateException("Tour holds are not available");
                tourHoldService.extend(holdId, until);
            }
        }
    }

    /** DECISIONS-3112 8.3: the local tour hold; setter-injected so the existing constructor stays unchanged. */
    private com.waylo.packagebookingservice.tour.TourHoldService tourHoldService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setTourHoldService(com.waylo.packagebookingservice.tour.TourHoldService tourHoldService) {
        this.tourHoldService = tourHoldService;
    }

    /** Abuse check 01.01.2027: at most N open splits per owner; setter-injected so the constructor (and its tests) stay unchanged. */
    private OpenOrderLimit openOrderLimit;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setOpenOrderLimit(OpenOrderLimit openOrderLimit) {
        this.openOrderLimit = openOrderLimit;
    }

    // ---------------------------------------------------------------- reads

    @Transactional(readOnly = true)
    public SplitResponse get(UUID userId, UUID orderId) {
        requireIdentity(userId);
        // D135: an order without a split answers 200 with no data instead of 404 (the pay pages ask for every order);
        // the same empty answer for any id, so it tells nothing about other people's orders
        OrderSplit split = splitRepository.findById(orderId).orElse(null);
        if (split == null) return null;
        List<OrderSplitShare> shares = shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId);
        requireMember(split, shares, userId);
        return view(split, findOrder(orderId), shares, userId, null);
    }

    /**
     * w2 (Okan 01.01.2027): the admin money view of an order shows who has paid his share, who has not, until when. The
     * caller is checked by the controller (ADMIN); null when the order has no split.
     */
    @Transactional(readOnly = true)
    public SplitResponse getForAdmin(UUID orderId) {
        OrderSplit split = splitRepository.findById(orderId).orElse(null);
        if (split == null) return null;
        return view(split, findOrder(orderId), shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId), null, null);
    }

    /** The caller's shares in OPEN splits of other people's orders. */
    @Transactional(readOnly = true)
    public List<InvitationResponse> invitations(UUID userId) {
        requireIdentity(userId);
        List<OrderSplitShare> mine = shareRepository.findByParticipantIdAndStatusIn(userId,
                List.of(SplitShareStatus.INVITED, SplitShareStatus.ACCEPTED, SplitShareStatus.DECLINED, SplitShareStatus.PAID));
        if (mine.isEmpty()) return List.of();
        Map<UUID, OrderSplit> splits = splitRepository.findByOrderIdInAndStatus(
                        mine.stream().map(OrderSplitShare::getOrderId).collect(Collectors.toSet()), SplitStatus.OPEN).stream()
                .filter(s -> !s.getOwnerId().equals(userId))
                .collect(Collectors.toMap(OrderSplit::getOrderId, s -> s));
        if (splits.isEmpty()) return List.of();
        Map<UUID, List<String>> items = new HashMap<>();
        for (OrderItem i : orderItemRepository.findByOrderIdIn(splits.keySet())) {
            if (i.getDescription() != null) items.computeIfAbsent(i.getOrderId(), k -> new ArrayList<>()).add(i.getDescription());
        }
        Map<UUID, Order> orders = orderRepository.findAllById(splits.keySet()).stream().collect(Collectors.toMap(Order::getId, o -> o));
        Map<UUID, String> names = displayNames(splits.values().stream().map(OrderSplit::getOwnerId).collect(Collectors.toSet()));
        List<InvitationResponse> out = new ArrayList<>();
        for (OrderSplitShare s : mine) {
            OrderSplit split = splits.get(s.getOrderId());
            Order order = orders.get(s.getOrderId());
            if (split == null || order == null) continue;
            out.add(new InvitationResponse(order.getId(), names.get(split.getOwnerId()), items.getOrDefault(order.getId(), List.of()),
                    order.getTotalAmount(), order.getCurrency(), s.getId(), s.getAmount(), s.getStatus().name(),
                    split.getStatus().name(), split.getDeadlineAt()));
        }
        out.sort((a, b) -> a.deadlineAt().compareTo(b.deadlineAt()));
        return out;
    }

    // ---------------------------------------------------------------- participant / owner actions

    public SplitResponse accept(UUID userId, UUID orderId, UUID shareId) {
        requireIdentity(userId);
        OrderSplit split = lockOpen(orderId);
        OrderSplitShare share = findShare(orderId, shareId);
        if (!share.getParticipantId().equals(userId)) throw new AccessDeniedException("Only the share's participant can accept it");
        if (share.getStatus() != SplitShareStatus.ACCEPTED) {
            if (share.getStatus() != SplitShareStatus.INVITED) throw shareState(share);
            setStatus(share, SplitShareStatus.ACCEPTED);
        }
        return view(split, findOrder(orderId), shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId), userId, null);
    }

    public SplitResponse decline(UUID userId, UUID orderId, UUID shareId) {
        requireIdentity(userId);
        OrderSplit split = lockOpen(orderId);
        OrderSplitShare share = findShare(orderId, shareId);
        if (!share.getParticipantId().equals(userId)) throw new AccessDeniedException("Only the share's participant can decline it");
        Order order = findOrder(orderId);
        if (share.getStatus() != SplitShareStatus.DECLINED) {
            if (userId.equals(split.getOwnerId())
                    || (share.getStatus() != SplitShareStatus.INVITED && share.getStatus() != SplitShareStatus.ACCEPTED)) {
                throw shareState(share);
            }
            setStatus(share, SplitShareStatus.DECLINED);
            share.setPayerId(null);
            Map<UUID, String> names = displayNames(withIds(split.getOwnerId(), List.of(userId)));
            SplitShareDeclinedEvent e = fill(new SplitShareDeclinedEvent(), split, order, split.getOwnerId(), names, share);
            e.setParticipantDisplayName(names.get(userId));
            eventPublisher.publishSplit(e);
        }
        return view(split, order, shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId), userId, null);
    }

    /** Owner gives a DECLINED share to another accepted friend (INVITED) or takes it himself (ACCEPTED). */
    public SplitResponse reassign(UUID userId, UUID orderId, UUID shareId, UUID participantId) {
        requireIdentity(userId);
        OrderSplit split = lockOpen(orderId);
        if (!split.getOwnerId().equals(userId)) throw new AccessDeniedException("Only the order owner can reassign a share");
        OrderSplitShare share = findShare(orderId, shareId);
        if (share.getStatus() != SplitShareStatus.DECLINED) throw shareState(share);
        if (participantId == null) throw new BusinessRuleException("SPLIT_PARTICIPANTS_INVALID", "participantId is required");
        List<OrderSplitShare> shares = shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId);
        Order order = findOrder(orderId);
        share.setPayerId(null);
        share.setPaymentIntentId(null);
        if (participantId.equals(userId)) {
            share.setParticipantId(userId);
            setStatus(share, SplitShareStatus.ACCEPTED);
        } else {
            if (shares.stream().anyMatch(s -> s.getParticipantId().equals(participantId))) {
                throw new BusinessRuleException("SPLIT_PARTICIPANTS_INVALID", "This person already has a share in the split");
            }
            requireFriends(userId, List.of(participantId));
            share.setParticipantId(participantId);
            setStatus(share, SplitShareStatus.INVITED);
            Map<UUID, String> names = displayNames(withIds(userId, List.of(participantId)));
            eventPublisher.publishSplit(fill(new SplitInvitedEvent(), split, order, participantId, names, share));
        }
        return view(split, order, shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId), userId, null);
    }

    /** Owner cancels split and order: holds released, every PAID share refunded in full. */
    public SplitResponse cancel(UUID userId, UUID orderId) {
        requireIdentity(userId);
        OrderSplit split = splitRepository.findByIdForUpdate(orderId).orElseThrow(() -> new ResourceNotFoundException("OrderSplit", "orderId", orderId));
        if (!split.getOwnerId().equals(userId)) throw new AccessDeniedException("Only the order owner can cancel the split");
        if (split.getStatus() != SplitStatus.OPEN) throw notOpen();
        CarPickupGuard.lockAndRequireNotPickedUp(orderItemRepository, orderItemRepository.findByOrderId(orderId)); // DECISIONS-3112 1.2
        List<OrderSplitShare> shares = terminate(split, SplitStatus.CANCELLED);
        return view(split, findOrder(orderId), shares, userId, null);
    }

    // ---------------------------------------------------------------- payment

    /** Requests a one-time code that lets the caller pay someone else's share. The code goes only to that person. */
    public ConsentRequestResponse requestConsent(UUID userId, UUID orderId, UUID shareId) {
        requireIdentity(userId);
        OrderSplit split = lockOpen(orderId);
        List<OrderSplitShare> shares = shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId);
        requireMember(split, shares, userId);
        OrderSplitShare share = findShare(orderId, shareId);
        if (share.getParticipantId().equals(userId)) {
            throw new BusinessRuleException("CONSENT_NOT_NEEDED", "This is your own share, pay it directly");
        }
        requirePayable(share);

        Instant now = clock.instant();
        if (codeRepository.countByShareIdAndPayerIdAndCreatedAtAfter(shareId, userId, now.minus(CONSENT_REQUEST_WINDOW))
                >= CONSENT_REQUEST_LIMIT) {
            throw new SplitException(429, "CONSENT_REQUEST_LIMIT", "Too many code requests for this share, try again later");
        }
        codeRepository.findFirstByShareIdAndPayerIdAndUsedAtIsNull(shareId, userId).ifPresent(old -> {
            old.setUsedAt(now); // superseded: one active code per share and payer
            codeRepository.saveAndFlush(old);
        });
        String code = String.format("%06d", random.nextInt(1_000_000));
        byte[] saltBytes = new byte[16];
        random.nextBytes(saltBytes);
        String salt = HexFormat.of().formatHex(saltBytes);
        SplitConsentCode row = new SplitConsentCode();
        row.setShareId(shareId);
        row.setPayerId(userId);
        row.setCodeSalt(salt);
        row.setCodeHash(hash(salt, code));
        row.setExpiresAt(now.plus(CODE_TTL));
        row.setAttempts(0);
        row.setCreatedAt(now);
        codeRepository.save(row);

        Map<UUID, String> names = displayNames(withIds(split.getOwnerId(), List.of(userId, share.getParticipantId())));
        SplitConsentCodeEvent e = fill(new SplitConsentCodeEvent(), split, findOrder(orderId), share.getParticipantId(), names, share);
        e.setPayerId(userId);
        e.setPayerDisplayName(names.get(userId));
        e.setConsentCode(code);
        e.setCodeExpiresAt(row.getExpiresAt());
        eventPublisher.publishSplit(e);
        log.info("Consent code issued for share {} of order {}", shareId, orderId); // never the code
        return new ConsentRequestResponse(shareId, row.getExpiresAt());
    }

    /**
     * Own ACCEPTED share, or someone else's share with a valid consent code. A wrong code counts an attempt and must be
     * committed, hence noRollbackFor on the business errors (they are all raised before any other write).
     */
    @Transactional(noRollbackFor = BusinessRuleException.class)
    public ShareIntentResponse createPaymentIntent(UUID userId, UUID orderId, UUID shareId, String consentCode) {
        requireIdentity(userId);
        OrderSplit split = lockOpen(orderId);
        List<OrderSplitShare> shares = shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId);
        requireMember(split, shares, userId);
        OrderSplitShare share = findShare(orderId, shareId);
        if (share.getParticipantId().equals(userId)) {
            if (share.getStatus() == SplitShareStatus.PAID) throw new SplitException(409, "SHARE_ALREADY_PAID", "Share is already paid");
            if (share.getStatus() != SplitShareStatus.ACCEPTED) throw shareState(share);
        } else {
            requirePayable(share);
            if (consentCode == null || consentCode.isBlank()) {
                throw new BusinessRuleException("CONSENT_CODE_REQUIRED", "Paying someone else's share needs their consent code");
            }
            verifyCode(shareId, userId, consentCode.trim());
        }
        var env = paymentShareClient.createShareIntent(orderId,
                new PaymentShareClient.ShareIntentRequest(shareId, userId, share.getAmount(), share.getCurrency(),
                        shareOffset(shares, shareId)));
        PaymentShareClient.ShareIntentDto dto = env == null ? null : env.data();
        if (dto == null || dto.resolvedId() == null) {
            throw new com.waylo.packagebookingservice.exception.PaymentUnavailableException("Payment service returned no intent");
        }
        share.setPayerId(userId);
        share.setPaymentIntentId(dto.resolvedId());
        share.setUpdatedAt(clock.instant());
        shareRepository.save(share);
        return new ShareIntentResponse(dto.resolvedId(), dto.amount() != null ? dto.amount() : share.getAmount(),
                dto.currency() != null ? dto.currency() : share.getCurrency());
    }

    /**
     * SPLIT-BILL-CONTRACT.md 7.1: sum of the amounts of the shares before {@code shareId} in the canonical order (createdAt,
     * then id as a string), scale 2. The shares tile the order total, so share k covers [offset, offset + amount).
     */
    static BigDecimal shareOffset(List<OrderSplitShare> shares, UUID shareId) {
        List<OrderSplitShare> ordered = shares.stream()
                .sorted(java.util.Comparator.comparing(OrderSplitShare::getCreatedAt,
                                java.util.Comparator.nullsFirst(java.util.Comparator.<Instant>naturalOrder()))
                        .thenComparing(s -> s.getId().toString()))
                .toList();
        BigDecimal offset = BigDecimal.ZERO.setScale(2);
        for (OrderSplitShare s : ordered) {
            if (s.getId().equals(shareId)) return offset;
            offset = offset.add(s.getAmount());
        }
        throw new IllegalStateException("Share " + shareId + " is not a share of this split");
    }

    private void verifyCode(UUID shareId, UUID payerId, String code) {
        Instant now = clock.instant();
        SplitConsentCode row = codeRepository.findFirstByShareIdAndPayerIdAndUsedAtIsNull(shareId, payerId).orElse(null);
        if (row == null || !now.isBefore(row.getExpiresAt()) || row.getAttempts() >= MAX_CODE_ATTEMPTS) {
            throw invalidCode();
        }
        boolean ok = MessageDigest.isEqual(hash(row.getCodeSalt(), code).getBytes(StandardCharsets.US_ASCII),
                row.getCodeHash().getBytes(StandardCharsets.US_ASCII));
        if (!ok) {
            row.setAttempts(row.getAttempts() + 1);
            codeRepository.save(row);
            throw invalidCode();
        }
        row.setUsedAt(now);
        codeRepository.save(row);
    }

    static String hash(String salt, String code) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest((salt + ":" + code).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private static BusinessRuleException invalidCode() {
        return new BusinessRuleException("CONSENT_CODE_INVALID", "Consent code is wrong or expired, request a new one");
    }

    /**
     * Internal (payment-service): a share intent was captured. Idempotent. Completes the split when every share is paid,
     * which runs the normal order paid path (holds confirmed, vouchers issued). A capture after the split ended gets
     * 409 ORDER_EXPIRED so payment-service refunds it, like a late whole-order payment.
     */
    public SplitResponse markSharePaid(UUID orderId, UUID shareId, UUID intentId, UUID payerId) {
        OrderSplit split = splitRepository.findByIdForUpdate(orderId).orElseThrow(() -> new ResourceNotFoundException("OrderSplit", "orderId", orderId));
        OrderSplitShare share = findShare(orderId, shareId);
        Order order = findOrder(orderId);
        if (share.getStatus() == SplitShareStatus.PAID || share.getStatus() == SplitShareStatus.REFUNDED) {
            return view(split, order, shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId), null, null);
        }
        if (split.getStatus() != SplitStatus.OPEN) {
            throw new OrderExpiredException("Split is " + split.getStatus() + ", the share payment must be refunded");
        }
        Instant now = clock.instant();
        share.setStatus(SplitShareStatus.PAID);
        if (payerId != null) share.setPayerId(payerId);
        if (share.getPayerId() == null) share.setPayerId(share.getParticipantId());
        if (intentId != null) share.setPaymentIntentId(intentId);
        share.setPaidAt(now);
        share.setUpdatedAt(now);
        shareRepository.save(share);

        List<OrderSplitShare> shares = shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId);
        if (shares.stream().allMatch(s -> s.getStatus() == SplitShareStatus.PAID)) {
            split.setStatus(SplitStatus.COMPLETED);
            split.setCompletedAt(now);
            splitRepository.saveAndFlush(split);
            orderService.markPaid(orderId);
            Map<UUID, String> names = displayNames(people(split, shares));
            for (UUID recipient : people(split, shares)) {
                SplitCompletedEvent e = fill(new SplitCompletedEvent(), split, order, recipient, names, ownShare(shares, recipient));
                e.setShareAmount(sumWhere(shares, s -> recipient.equals(s.getParticipantId())));
                eventPublisher.publishSplit(e);
            }
            log.info("Split of order {} completed", orderId);
        }
        return view(split, findOrder(orderId), shares, null, null);
    }

    // ---------------------------------------------------------------- expiry

    /** Scheduler: expires an OPEN split past its deadline. Skip-locked, re-checked, idempotent. */
    public boolean expireIfDue(UUID orderId, Instant now) {
        OrderSplit split = splitRepository.findByIdForUpdateSkipLocked(orderId).orElse(null);
        if (split == null || split.getStatus() != SplitStatus.OPEN || !split.getDeadlineAt().isBefore(now)) return false;
        terminate(split, SplitStatus.EXPIRED);
        log.info("Split of order {} expired unpaid", orderId);
        return true;
    }

    /** Refunds paid shares (payment-service share-intent refund, one call per order), cancels the order, ends the split. */
    private List<OrderSplitShare> terminate(OrderSplit split, SplitStatus status) {
        UUID orderId = split.getOrderId();
        List<OrderSplitShare> shares = shareRepository.findByOrderIdOrderByCreatedAtAsc(orderId);
        Map<UUID, BigDecimal> refunds = new HashMap<>();
        if (shares.stream().anyMatch(s -> s.getStatus() == SplitShareStatus.PAID)) {
            paymentShareClient.refundShareIntents(orderId); // throws when payment-service is down: nothing changes, retried
            Instant now = clock.instant();
            for (OrderSplitShare s : shares) {
                if (s.getStatus() != SplitShareStatus.PAID) continue;
                refunds.merge(s.getPayerId() != null ? s.getPayerId() : s.getParticipantId(), s.getAmount(), BigDecimal::add);
                s.setStatus(SplitShareStatus.REFUNDED);
                s.setUpdatedAt(now);
            }
            shareRepository.saveAll(shares);
        }
        orderService.cancelForSplit(orderId);
        split.setStatus(status);
        splitRepository.saveAndFlush(split);
        if (status == SplitStatus.EXPIRED) {
            Order order = findOrder(orderId);
            Set<UUID> people = people(split, shares);
            Map<UUID, String> names = displayNames(people);
            for (UUID recipient : people) {
                SplitExpiredEvent e = fill(new SplitExpiredEvent(), split, order, recipient, names, ownShare(shares, recipient));
                e.setShareAmount(sumWhere(shares, s -> recipient.equals(s.getParticipantId())));
                e.setRefundAmount(refunds.get(recipient));
                eventPublisher.publishSplit(e);
            }
        }
        return shares;
    }

    // ---------------------------------------------------------------- helpers

    private OrderSplit lockOpen(UUID orderId) {
        OrderSplit split = splitRepository.findByIdForUpdate(orderId).orElseThrow(() -> new ResourceNotFoundException("OrderSplit", "orderId", orderId));
        if (split.getStatus() != SplitStatus.OPEN || !clock.instant().isBefore(split.getDeadlineAt())) throw notOpen();
        return split;
    }

    private static SplitException notOpen() {
        return new SplitException(409, "SPLIT_NOT_OPEN", "Split is no longer open");
    }

    private static SplitException shareState(OrderSplitShare share) {
        return new SplitException(409, "SHARE_STATE_INVALID", "Share is " + share.getStatus());
    }

    private static void requirePayable(OrderSplitShare share) {
        if (share.getStatus() == SplitShareStatus.PAID) throw new SplitException(409, "SHARE_ALREADY_PAID", "Share is already paid");
        if (share.getStatus() != SplitShareStatus.INVITED && share.getStatus() != SplitShareStatus.ACCEPTED) throw shareState(share);
    }

    private void setStatus(OrderSplitShare share, SplitShareStatus status) {
        share.setStatus(status);
        share.setUpdatedAt(clock.instant());
        shareRepository.save(share);
    }

    private OrderSplit findSplit(UUID orderId) {
        return splitRepository.findById(orderId).orElseThrow(() -> new ResourceNotFoundException("OrderSplit", "orderId", orderId));
    }

    private Order findOrder(UUID orderId) {
        return orderRepository.findById(orderId).orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
    }

    private OrderSplitShare findShare(UUID orderId, UUID shareId) {
        return shareRepository.findById(shareId).filter(s -> s.getOrderId().equals(orderId))
                .orElseThrow(() -> new ResourceNotFoundException("SplitShare", "id", shareId));
    }

    private static void requireMember(OrderSplit split, List<OrderSplitShare> shares, UUID userId) {
        if (split.getOwnerId().equals(userId)) return;
        if (shares.stream().noneMatch(s -> s.getParticipantId().equals(userId))) {
            throw new AccessDeniedException("You are not part of this split");
        }
    }

    private static void requireIdentity(UUID userId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
    }

    /** Owner, every participant and every payer of a paid share. */
    private static Set<UUID> people(OrderSplit split, List<OrderSplitShare> shares) {
        Set<UUID> out = new LinkedHashSet<>();
        out.add(split.getOwnerId());
        for (OrderSplitShare s : shares) {
            out.add(s.getParticipantId());
            if (s.getPayerId() != null && (s.getStatus() == SplitShareStatus.PAID || s.getStatus() == SplitShareStatus.REFUNDED)) out.add(s.getPayerId());
        }
        return out;
    }

    private static OrderSplitShare ownShare(List<OrderSplitShare> shares, UUID userId) {
        return shares.stream().filter(s -> s.getParticipantId().equals(userId)).findFirst().orElse(null);
    }

    private static BigDecimal sumWhere(List<OrderSplitShare> shares, java.util.function.Predicate<OrderSplitShare> p) {
        BigDecimal sum = shares.stream().filter(p).map(OrderSplitShare::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        return sum.signum() == 0 ? null : sum;
    }

    private static Collection<UUID> withIds(UUID first, Collection<UUID> more) {
        Set<UUID> out = new LinkedHashSet<>();
        out.add(first);
        out.addAll(more);
        return out;
    }

    private <E extends SplitEvent> E fill(E e, OrderSplit split, Order order, UUID recipient, Map<UUID, String> names, OrderSplitShare share) {
        e.setOrderId(split.getOrderId());
        e.setOwnerId(split.getOwnerId());
        e.setOwnerDisplayName(names.get(split.getOwnerId()));
        e.setRecipientId(recipient);
        e.setRecipientIds(List.of(recipient));
        e.setCurrency(order.getCurrency());
        e.setTotalAmount(order.getTotalAmount());
        e.setDeadlineAt(split.getDeadlineAt());
        if (share != null) {
            e.setShareId(share.getId());
            e.setShareAmount(share.getAmount());
            e.setShareParts(share.getParts());
            e.setParticipantDisplayName(names.get(share.getParticipantId()));
        }
        return e;
    }

    /** Best effort: names are decoration, crm being down must not block a payment or an expiry. */
    Map<UUID, String> displayNames(Collection<UUID> ids) {
        Map<UUID, String> out = new HashMap<>();
        if (ids.isEmpty()) return out;
        try {
            var env = crmClient.displayNames(ids.stream().filter(Objects::nonNull).map(UUID::toString).distinct().collect(Collectors.joining(",")));
            if (env != null && env.data() != null) {
                env.data().forEach((k, v) -> {
                    try {
                        out.put(UUID.fromString(k), v);
                    } catch (IllegalArgumentException ignored) {
                        // not an id
                    }
                });
            }
        } catch (RuntimeException e) {
            log.warn("Display names unavailable: {}", e.getMessage());
        }
        return out;
    }

    private SplitResponse view(OrderSplit split, Order order, List<OrderSplitShare> shares, UUID userId, Map<UUID, String> known) {
        Map<UUID, String> names = known;
        if (names == null || !names.keySet().containsAll(people(split, shares))) names = displayNames(people(split, shares));
        UUID myShare = userId == null ? null : shares.stream().filter(s -> s.getParticipantId().equals(userId))
                .map(OrderSplitShare::getId).findFirst().orElse(null);
        Map<UUID, String> n = names;
        List<ShareView> views = shares.stream().map(s -> new ShareView(s.getId(), s.getParticipantId(), n.get(s.getParticipantId()),
                s.getAmount(), s.getCurrency(), s.getStatus().name(),
                s.getPaidAt() != null && s.getPayerId() != null ? n.get(s.getPayerId()) : null, s.getPaidAt(), s.getParts())).toList();
        return new SplitResponse(split.getOrderId(), split.getStatus().name(), split.getOwnerId(), n.get(split.getOwnerId()),
                split.getDeadlineAt(), myShare, order.getCurrency(), order.getTotalAmount(), views);
    }

    /** Used by OrderServiceImpl visibility checks. */
    static Set<SplitShareStatus> visibleStatuses() { return VISIBLE; }
}
