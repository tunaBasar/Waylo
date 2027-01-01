package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.tenant.TenantContext;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.Voucher;
import com.waylo.packagebookingservice.domain.VoucherStatus;
import com.waylo.packagebookingservice.dto.RedeemResponse;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.AuthorizationUnavailableException;
import com.waylo.packagebookingservice.exception.VoucherException;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.event.OrderItemRedeemedEvent;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.VoucherRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Partner QR redemption. The permission check runs first (unauthorized callers cannot probe vouchers and do not feed the
 * failure counter). The rest follows the contract order: payload format, voucher + constant-time hash match, supplier,
 * status, validity window. State change and escrow release happen in ONE local transaction under a row lock.
 */
@Service
public class VoucherRedemptionService {

    static final Pattern PAYLOAD = Pattern.compile("^WAYLO1:([0-9a-fA-F-]{36}):([A-Za-z0-9_-]{22})$");
    private static final Logger log = LoggerFactory.getLogger(VoucherRedemptionService.class);

    private final VoucherRepository voucherRepository;
    private final OrderItemRepository orderItemRepository;
    private final PaymentEscrowClient paymentEscrowClient;
    private final AuthAccessClient authAccessClient;
    private final RedemptionAttemptLimiter limiter;
    private final TransactionTemplate tx;
    private final OrderRepository orderRepository;
    private final OrderEventPublisher eventPublisher;
    private final com.waylo.packagebookingservice.client.CarRentalPickupClient carPickupClient;
    private final com.waylo.packagebookingservice.client.BusBoardingClient busBoardingClient;
    /** SHORT-CODE-CONTRACT: hashes the typed short code (null in old test wiring: short codes are then INVALID). */
    private final VoucherService voucherService;

    /** DECISIONS-3112 1.1: the scan answer of a CAR item, whose money opens with the return record. */
    public static final String CAR_PICKUP_NOTICE = "Araç teslim edildi. Ödemeniz, aracın dönüşü kaydedilince size aktarılır.";

    public VoucherRedemptionService(VoucherRepository voucherRepository, OrderItemRepository orderItemRepository,
                                    PaymentEscrowClient paymentEscrowClient, AuthAccessClient authAccessClient,
                                    RedemptionAttemptLimiter limiter, PlatformTransactionManager txManager,
                                    OrderRepository orderRepository, OrderEventPublisher eventPublisher,
                                    com.waylo.packagebookingservice.client.CarRentalPickupClient carPickupClient,
                                    com.waylo.packagebookingservice.client.BusBoardingClient busBoardingClient,
                                    VoucherService voucherService) {
        this.voucherService = voucherService;
        this.carPickupClient = carPickupClient;
        this.busBoardingClient = busBoardingClient;
        this.voucherRepository = voucherRepository;
        this.orderItemRepository = orderItemRepository;
        this.paymentEscrowClient = paymentEscrowClient;
        this.authAccessClient = authAccessClient;
        this.limiter = limiter;
        this.tx = new TransactionTemplate(txManager);
        this.orderRepository = orderRepository;
        this.eventPublisher = eventPublisher;
    }

    public RedeemResponse redeem(UUID userId, UUID orgId, String payload) {
        return redeem(userId, orgId, payload, null, null);
    }

    /** pickupOdometer and pickupFuel are optional values a CAR pickup passes to car-rental-service. */
    public RedeemResponse redeem(UUID userId, UUID orgId, String payload, Integer pickupOdometer, Integer pickupFuel) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        com.waylo.packagebookingservice.client.HotelScope scope = requireRedeemPermission(userId, orgId);
        if (limiter.isBlocked(orgId)) {
            throw new VoucherException("TOO_MANY_ATTEMPTS", HttpStatus.TOO_MANY_REQUESTS);
        }
        // SHORT-CODE-CONTRACT 2: a short code takes its own atomic, fail-closed try before any lookup
        if (isShortCode(payload)) limiter.takeShortAttempt(orgId);
        try {
            return tx.execute(status -> doRedeem(userId, orgId, scope, payload, pickupOdometer, pickupFuel));
        } catch (VoucherException e) {
            limiter.recordFailure(orgId);
            throw e;
        }
    }

    private RedeemResponse doRedeem(UUID userId, UUID orgId, com.waylo.packagebookingservice.client.HotelScope scope, String payload, Integer pickupOdometer, Integer pickupFuel) {
        Voucher v;
        if (isShortCode(payload)) {
            v = voucherRepository.findByIdForUpdate(shortCodeVoucher(orgId, payload)).orElseThrow(VoucherRedemptionService::invalid);
        } else {
            Matcher m = payload == null ? null : PAYLOAD.matcher(payload.trim());
            if (m == null || !m.matches()) throw invalid();
            UUID voucherId;
            try {
                voucherId = UUID.fromString(m.group(1));
            } catch (IllegalArgumentException e) {
                throw invalid();
            }
            v = voucherRepository.findByIdForUpdate(voucherId).orElseThrow(VoucherRedemptionService::invalid);
            byte[] given = VoucherService.hash(m.group(2)).getBytes(StandardCharsets.UTF_8);
            if (!MessageDigest.isEqual(given, v.getCodeHash().getBytes(StandardCharsets.UTF_8))) throw invalid();
        }

        OrderItem item = orderItemRepository.findById(v.getOrderItemId()).orElseThrow(VoucherRedemptionService::invalid);
        if (!orgId.equals(item.getSupplierOrganizationId())) {
            throw new VoucherException("WRONG_SUPPLIER", HttpStatus.UNPROCESSABLE_ENTITY);
        }
        if (!scope.covers(item.getHotelId())) {
            // D148: the booking is for another hotel of the chain. Its name only (the reception sends the guest there),
            // nothing of the guest. Nothing is changed, and it is no failed attempt of a guessed code.
            throw new VoucherException("WRONG_HOTEL", HttpStatus.FORBIDDEN).withHotel(hotelName(item.getDescription()));
        }
        if (v.getStatus() == VoucherStatus.REDEEMED) {
            throw new VoucherException("ALREADY_REDEEMED", HttpStatus.CONFLICT, v.getRedeemedAt());
        }
        if (v.getStatus() == VoucherStatus.VOID) throw new VoucherException("VOID", HttpStatus.UNPROCESSABLE_ENTITY);
        Instant now = Instant.now();
        if (now.isBefore(v.getValidFrom())) throw new VoucherException("NOT_YET_VALID", HttpStatus.UNPROCESSABLE_ENTITY).withWindow(v.getValidFrom(), v.getValidUntil());
        if (now.isAfter(v.getValidUntil())) throw new VoucherException("EXPIRED", HttpStatus.UNPROCESSABLE_ENTITY).withWindow(v.getValidFrom(), v.getValidUntil());

        v.setStatus(VoucherStatus.REDEEMED);
        v.setRedeemedAt(now);
        v.setRedeemedByUserId(userId);
        voucherRepository.saveAndFlush(v);

        if (item.getVertical() == com.waylo.packagebookingservice.domain.OrderItemVertical.CAR && item.getFulfillmentRef() != null) {
            // DECISIONS-3112 1.1: the car is handed over, the escrow stays HELD until the company records the return; no
            // loyalty event now (RentalReturnReleaseService sends it with the release). A refusal of car-rental-service
            // (CarRejectedException with its code) propagates and rolls the voucher back to ACTIVE. The item row is locked
            // after the voucher (same order as every cancel path), so a cancel at the same moment waits or wins first.
            orderItemRepository.lockItem(item.getId());
            carPickupClient.pickup(item.getFulfillmentRef(),
                    new com.waylo.packagebookingservice.client.CarRentalPickupClient.PickupRequest(pickupOdometer, pickupFuel));
            item.setPickedUpAt(now);
            orderItemRepository.save(item);
            log.info("Voucher {} redeemed by org {}: car picked up, escrow stays held", v.getId(), orgId);
            return new RedeemResponse(v.getId(), item.getId(), item.getDescription(), null, item.getCurrency(), now,
                    item.getPassengerFirstName(), item.getPassengerLastName(), item.getAdults(), item.getChildrenCount(),
                    CAR_PICKUP_NOTICE, item.getFulfillmentRef());
        }

        // Outbox row joins this transaction: it commits with the redemption and rolls back with it. Written before the
        // remote escrow release so an outbox failure rolls back before money moves.
        publishRedeemed(item);
        // Any failure here (503 payment unavailable, 422 escrow state) propagates and rolls the voucher back to ACTIVE.
        PaymentEscrowClient.EscrowDto escrow = paymentEscrowClient.release(item.getId()).data();
        log.info("Voucher {} redeemed by org {}", v.getId(), orgId);
        RedeemResponse.BusBoarding bus = item.getVertical() == com.waylo.packagebookingservice.domain.OrderItemVertical.BUS
                && item.getFulfillmentRef() != null ? busArrived(item.getFulfillmentRef(), userId) : null;
        return new RedeemResponse(v.getId(), item.getId(), item.getDescription(),
                escrow == null ? null : escrow.supplierAmount(), escrow == null ? item.getCurrency() : escrow.currency(), now,
                item.getPassengerFirstName(), item.getPassengerLastName(), item.getAdults(), item.getChildrenCount(), null, null, bus);
    }

    /**
     * BUS-BOARDING-CONTRACT.md 2: last step, after the money moved. Boarding is information only, so unlike the car pickup
     * a failure never rolls the redeem back: the answer says recorded=false and the conductor ticks in the list.
     */
    RedeemResponse.BusBoarding busArrived(UUID bookingId, UUID userId) {
        try {
            var dto = busBoardingClient.arrived(bookingId, new com.waylo.packagebookingservice.client.BusBoardingClient.ArrivedRequest(userId)).data();
            if (dto == null) return new RedeemResponse.BusBoarding(bookingId, null, 0, 0, false);
            return new RedeemResponse.BusBoarding(bookingId, dto.tripId(), dto.passengers(), dto.boarded(), true);
        } catch (RuntimeException e) {
            log.warn("Bus boarding of booking {} not recorded at the scan: {}", bookingId, e.getMessage());
            return new RedeemResponse.BusBoarding(bookingId, null, 0, 0, false);
        }
    }

    /** Package visible for the return release (DECISIONS-3112 1.4): the loyalty event the scan sent before. */
    void publishRedeemed(OrderItem item) {
        var order = orderRepository.findById(item.getOrderId()).orElse(null);
        if (order == null) return;
        eventPublisher.publishOrderItemRedeemed(new OrderItemRedeemedEvent(
                order.getId(), item.getId(), order.getCustomerId(), item.getCurrency(), earnBase(item)));
    }

    /**
     * LOYALTY-CONTRACT.md 2/8: points are earned on what the customer actually paid for the item: the net amount (after the
     * promo, an open-ticket coupon and the "Puan indirimi" share), never on the flight service fee. Old rows without a net
     * amount fall back to gross, then unit x quantity. A coupon-paid item has net 0 and earns nothing.
     */
    static java.math.BigDecimal earnBase(OrderItem item) {
        if (item.getNetAmount() != null) return item.getNetAmount();
        if (item.getGrossAmount() != null) return item.getGrossAmount();
        return item.getUnitAmount().multiply(java.math.BigDecimal.valueOf(item.getQuantity()));
    }

    /** The hotel name is the first part of a hotel item's description ("Kaş Mavi Konak · Deluxe · 01.02-03.02, ..."). */
    static String hotelName(String description) {
        if (description == null) return null;
        int i = description.indexOf(" · ");
        return i > 0 ? description.substring(0, i).trim() : null;
    }

    private static VoucherException invalid() {
        return new VoucherException("INVALID_VOUCHER", HttpStatus.UNPROCESSABLE_ENTITY);
    }

    private boolean isShortCode(String payload) {
        return voucherService != null && VoucherService.normalizeShort(payload) != null;
    }

    /**
     * SHORT-CODE-CONTRACT 2: match inside the calling organization, any status (the normal checks answer used or void
     * codes as with the QR). Two hits: the single ACTIVE one; two ACTIVE ones are AMBIGUOUS_CODE.
     */
    private UUID shortCodeVoucher(UUID orgId, String payload) {
        String hash = voucherService.shortHash(VoucherService.normalizeShort(payload));
        List<Voucher> hits = voucherRepository.findByShortCodeInOrganization(orgId, hash);
        if (hits.isEmpty()) throw invalid();
        if (hits.size() == 1) return hits.get(0).getId();
        List<Voucher> active = hits.stream().filter(x -> x.getStatus() == VoucherStatus.ACTIVE).toList();
        if (active.size() > 1) throw new VoucherException("AMBIGUOUS_CODE", HttpStatus.CONFLICT);
        if (active.size() == 1) return active.get(0).getId();
        // only used or void ones: the latest answers (its status says what happened)
        return hits.stream().max(java.util.Comparator.comparing(x -> x.getRedeemedAt() == null ? Instant.EPOCH : x.getRedeemedAt()))
                .orElseThrow().getId();
    }

    private com.waylo.packagebookingservice.client.HotelScope requireRedeemPermission(UUID userId, UUID orgId) {
        AuthAccessClient.AccessDecision decision;
        try {
            decision = authAccessClient.check(userId, orgId, "RESERVATION_REDEEM");
        } catch (RuntimeException e) {
            log.warn("Authorization service unavailable for userId={}, permission=RESERVATION_REDEEM", userId);
            throw new AuthorizationUnavailableException("Authorization service unavailable");
        }
        if (decision == null || !decision.allowed()) {
            throw new AccessDeniedException("Not allowed to redeem vouchers for this organization");
        }
        TenantContext.authorizePartner(orgId); // DB RLS: partner mode scoped to this organization
        return com.waylo.packagebookingservice.client.HotelScope.of(decision);
    }
}
