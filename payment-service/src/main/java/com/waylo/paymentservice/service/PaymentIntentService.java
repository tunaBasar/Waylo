package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
import com.waylo.paymentservice.domain.PayoutAccountStatus;
import com.waylo.paymentservice.domain.ShareItemAllocation;
import com.waylo.paymentservice.domain.ReleaseTrigger;
import com.waylo.paymentservice.domain.SupplierPayoutAccount;
import com.waylo.paymentservice.domain.Vertical;
import com.waylo.paymentservice.dto.CustomerEscrowItemView;
import com.waylo.paymentservice.dto.IntentResponse;
import com.waylo.paymentservice.dto.OrderPaymentResponse;
import com.waylo.paymentservice.dto.ShareIntentDtos;
import com.waylo.paymentservice.exception.ConflictException;
import com.waylo.paymentservice.exception.AccessDeniedException;
import com.waylo.paymentservice.exception.AuthenticationRequiredException;
import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.exception.OrderIsSplitException;
import com.waylo.paymentservice.exception.ResourceNotFoundException;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import com.waylo.paymentservice.repository.ShareItemAllocationRepository;
import com.waylo.paymentservice.repository.SupplierPayoutAccountRepository;
import com.waylo.observability.BusinessMetrics;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Customer payment flow: intent (amount taken from the order, never from the client) and confirm (capture into escrow).
 */
@Service
public class PaymentIntentService {

    private static final Logger log = LoggerFactory.getLogger(PaymentIntentService.class);

    private final PaymentIntentRepository intentRepository;
    private final EscrowItemRepository escrowRepository;
    private final SupplierPayoutAccountRepository payoutAccountRepository;
    private final CommissionService commissionService;
    private final LedgerService ledgerService;
    private final OrderClient orderClient;
    private final PaymentProvider provider;
    private final ShareItemAllocationRepository allocationRepository;

    public PaymentIntentService(PaymentIntentRepository intentRepository,
                                EscrowItemRepository escrowRepository,
                                SupplierPayoutAccountRepository payoutAccountRepository,
                                CommissionService commissionService,
                                LedgerService ledgerService,
                                OrderClient orderClient,
                                PaymentProvider provider,
                                ShareItemAllocationRepository allocationRepository) {
        this.intentRepository = intentRepository;
        this.escrowRepository = escrowRepository;
        this.payoutAccountRepository = payoutAccountRepository;
        this.commissionService = commissionService;
        this.ledgerService = ledgerService;
        this.orderClient = orderClient;
        this.provider = provider;
        this.allocationRepository = allocationRepository;
    }

    /** One planned escrow item: validated order item plus its commission snapshot. */
    record Plan(OrderClient.OrderItemDto item, Vertical vertical, BigDecimal rate, CommissionService.DiscountSplit split) {}

    @Transactional
    public IntentResponse createIntent(UUID userId, String role, UUID orderId) {
        requireCustomer(userId, role);

        PaymentIntent existing = intentRepository.findByOrderId(orderId).orElse(null);
        if (existing != null) {
            requireOwner(userId, existing);
            return IntentResponse.from(existing);
        }

        OrderClient.OrderDto order = loadOrder(orderId);
        if (!userId.equals(order.customerId())) {
            throw new AccessDeniedException("Order does not belong to the authenticated customer");
        }
        if (order.isSplit() || !intentRepository.findByOrderIdAndShareIdIsNotNull(orderId).isEmpty()) {
            throw new OrderIsSplitException();
        }
        List<Plan> plans = plan(order);

        PaymentIntent intent = new PaymentIntent();
        intent.setId(UUID.randomUUID());
        intent.setOrderId(orderId);
        intent.setCustomerId(userId);
        intent.setAmount(order.totalAmount());
        intent.setCurrency(order.currency());
        intent.setStatus(PaymentIntentStatus.REQUIRES_PAYMENT);
        intent.setProvider(provider.name());
        intent.setIdempotencyKey("intent-" + orderId);
        return IntentResponse.from(intentRepository.saveAndFlush(intent));
    }

    /**
     * Capture into escrow. Declined: FAILED, nothing held, order untouched (the customer may confirm again with another token).
     * Approved: escrow items + ledger + order marked paid. If package-booking rejects the paid call (e.g. hold expired) the
     * provider payment is cancelled and the whole local transaction rolls back, so money and order never disagree.
     * Order became split after the whole-order intent was created: the intent is CANCELLED (kept, no rollback) and 409
     * ORDER_IS_SPLIT, nothing authorized, no escrow, no ledger.
     */
    @Transactional(noRollbackFor = OrderIsSplitException.class)
    public IntentResponse confirm(UUID userId, String role, UUID intentId, String paymentToken) {
        requireCustomer(userId, role);
        PaymentIntent intent = intentRepository.findByIdForUpdate(intentId)
                .orElseThrow(() -> new ResourceNotFoundException("PaymentIntent", "id", intentId));
        requireOwner(userId, intent);

        switch (intent.getStatus()) {
            case REQUIRES_PAYMENT, FAILED -> { /* payable */ }
            case CANCELLED -> throw new BusinessRuleException("INTENT_CANCELLED", "Payment intent was cancelled");
            default -> { return IntentResponse.from(intent); } // already captured: idempotent
        }
        if (intent.getShareId() != null) return confirmShare(userId, intent, paymentToken);

        OrderClient.OrderDto order = loadOrder(intent.getOrderId());
        if (!"PENDING".equals(order.status())) {
            throw new BusinessRuleException("ORDER_NOT_PAYABLE", "Order is " + order.status() + ", it cannot be paid");
        }
        if (!userId.equals(order.customerId())) {
            throw new AccessDeniedException("Order does not belong to the authenticated customer");
        }
        if (order.isSplit() || !intentRepository.findByOrderIdAndShareIdIsNotNull(intent.getOrderId()).isEmpty()) {
            intent.setStatus(PaymentIntentStatus.CANCELLED);
            intentRepository.saveAndFlush(intent);
            throw new OrderIsSplitException();
        }
        List<Plan> plans = plan(order);
        intent.setAmount(order.totalAmount());
        intent.setCurrency(order.currency());

        List<PaymentProvider.ItemAllocation> allocations = new ArrayList<>();
        for (Plan p : plans) {
            allocations.add(new PaymentProvider.ItemAllocation(p.item().orderItemId(), subMerchantKey(p.item().supplierOrganizationId()),
                    p.item().amount(), p.split().supplier()));
        }
        PaymentProvider.AuthorizeResult result = ZeroPayment.isZero(intent.getAmount())
                // BUS-COMPLIANCE 10.2: fully paid by a coupon (and points): nothing to charge, no card payment
                ? ZeroPayment.authorized(intent.getId())
                : provider.authorize(new PaymentProvider.AuthorizeRequest(
                        intent.getId(), intent.getOrderId(), userId, intent.getAmount(), intent.getCurrency(), paymentToken,
                        intent.getIdempotencyKey(), allocations));

        if (!result.success()) {
            intent.setStatus(PaymentIntentStatus.FAILED);
            intent.setFailureCode(result.failureCode());
            BusinessMetrics.increment("waylo.payments", "outcome", "failed");
            return IntentResponse.from(intentRepository.saveAndFlush(intent));
        }

        intent.setProviderPaymentId(result.providerPaymentId());
        intent.setStatus(PaymentIntentStatus.AUTHORIZED);
        intent.setFailureCode(null);
        holdInEscrow(intent, plans, result.itemRefs(), Instant.now());
        intentRepository.saveAndFlush(intent);

        try {
            OrderClient.Envelope<OrderClient.OrderDto> paid = orderClient.markPaid(intent.getOrderId());
            refundFailedItems(intent, paid == null || paid.data() == null ? null : paid.data().refundItemIds());
        } catch (RuntimeException e) {
            try {
                ZeroPayment.cancel(provider, result.providerPaymentId());
            } catch (RuntimeException cancelFailure) {
                log.error("Could not cancel provider payment {} after order paid-call failure, reconcile manually",
                        result.providerPaymentId(), cancelFailure);
            }
            throw e; // rolls the local transaction back: no escrow, no ledger, intent unchanged
        }
        BusinessMetrics.increment("waylo.payments", "outcome", "confirmed");
        return IntentResponse.from(intent);
    }

    /**
     * The single place that books a capture: one HELD escrow item plus its capture ledger legs per planned order item.
     * Used by confirm and by the reconciliation repair, so a repaired escrow equals what confirm would have created.
     * Idempotent per order item: an existing escrow item or an existing capture ledger group is never written twice.
     */
    private void holdInEscrow(PaymentIntent intent, List<Plan> plans, java.util.Map<UUID, String> itemRefs, Instant now) {
        holdInEscrow(intent, plans, itemRefs, now, List.of(intent));
    }

    /**
     * Same as above; {@code funders} are the intents whose money funds the items. Single payer: just {@code intent}. Split
     * bill: every captured share intent ({@code intent} is the anchor the escrow items point at) and each item's capture is
     * booked per funder pro rata ({@link SplitShares#partsOf}), correlation = that funder.
     */
    private void holdInEscrow(PaymentIntent intent, List<Plan> plans, java.util.Map<UUID, String> itemRefs, Instant now,
                              List<PaymentIntent> funders) {
        for (Plan p : plans) {
            if (escrowRepository.findByOrderItemId(p.item().orderItemId()).isEmpty()) {
                EscrowItem e = new EscrowItem();
                e.setId(UUID.randomUUID());
                e.setPaymentIntentId(intent.getId());
                e.setOrderId(intent.getOrderId());
                e.setOrderItemId(p.item().orderItemId());
                e.setVertical(p.vertical());
                e.setSupplierOrganizationId(p.item().supplierOrganizationId());
                e.setGrossAmount(p.item().effectiveGross());
                e.setChargedAmount(p.item().amount());
                e.setDiscountAmount(p.item().effectiveDiscount());
                e.setDiscountFundedBy(p.item().effectiveDiscount().signum() > 0 ? p.item().discountFundedBy() : null);
                e.setOpenTicketSourceOrderId(p.item().openTicketSourceOrderId());
                e.setOpenTicketAmount(p.item().openTicketAmount());
                e.setCommissionRate(p.rate());
                e.setCommissionAmount(p.split().commission());
                e.setSupplierAmount(p.split().supplier());
                e.setCurrency(p.item().currency());
                e.setStatus(EscrowStatus.HELD);
                e.setReleaseTrigger(triggerFor(p.vertical()));
                e.setProviderItemRef(itemRefs == null ? null : itemRefs.get(p.item().orderItemId()));
                e.setHeldAt(now);
                escrowRepository.save(e);
            }
            if (!ledgerService.hasCapture(intent.getOrderId(), p.item().orderItemId())) {
                if (intent.getShareId() == null) {
                    ledgerService.recordCapture(intent.getOrderId(), p.item().orderItemId(), p.item().amount(),
                            p.item().currency(), intent.getId());
                } else {
                    List<ShareItemAllocation> rows = SplitShares.rowsCovering(
                            allocationRepository.findByOrderIdAndOrderItemId(intent.getOrderId(), p.item().orderItemId()),
                            p.item().amount(), funders);
                    if (!rows.isEmpty()) {
                        // 7.2: capture booked per allocation row, correlation = that row's intent
                        for (ShareItemAllocation row : rows) {
                            ledgerService.recordCapture(intent.getOrderId(), p.item().orderItemId(), row.getAmount(),
                                    p.item().currency(), row.getPaymentIntentId());
                        }
                        continue;
                    }
                    List<BigDecimal> parts = SplitShares.partsOf(p.item().amount(), funders);
                    for (int i = 0; i < funders.size(); i++) {
                        if (parts.get(i).signum() <= 0) continue;
                        ledgerService.recordCapture(intent.getOrderId(), p.item().orderItemId(), parts.get(i),
                                p.item().currency(), funders.get(i).getId());
                    }
                }
            }
        }
        // FLIGHT-AGENT-CONTRACT.md section 1.3: the service fee is platform revenue at capture, never escrowed
        BigDecimal fee = plans.stream().map(p -> p.item().effectiveServiceFee()).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (fee.signum() > 0 && !ledgerService.hasServiceFee(intent.getOrderId())) {
            ledgerService.recordServiceFee(intent.getOrderId(), fee, intent.getCurrency(), intent.getId());
        }
    }

    /**
     * RM-27 repair: the order is CONFIRMED but this AUTHORIZED intent has no escrow (the paid call committed on the order side
     * while the local confirm rolled back or crashed). Books the same escrow and ledger rows confirm would have. Idempotent.
     * The provider item refs are not known here (null) and are not needed by the TEST provider.
     */
    @Transactional
    public void repairEscrow(PaymentIntent intent, OrderClient.OrderDto order) {
        List<Plan> plans = plan(order);
        intent.setAmount(order.totalAmount());
        intent.setCurrency(order.currency());
        holdInEscrow(intent, plans, null, Instant.now());
        List<EscrowItem> held = escrowRepository.findByPaymentIntentId(intent.getId());
        if (!held.isEmpty()) intent.setStatus(EscrowService.deriveStatus(held.stream().map(EscrowItem::getStatus).toList()));
        intentRepository.saveAndFlush(intent);
    }

    /**
     * Package orders (PACKAGE-ORDER-CONTRACT.md section 4): items whose hold confirm failed after capture are refunded
     * from escrow right here, in the same transaction, the rest of the order stays paid.
     */
    private void refundFailedItems(PaymentIntent intent, List<UUID> orderItemIds) {
        if (orderItemIds == null || orderItemIds.isEmpty()) return;
        for (UUID orderItemId : orderItemIds) {
            EscrowItem e = escrowRepository.findByOrderItemId(orderItemId)
                    .orElseThrow(() -> new ResourceNotFoundException("EscrowItem", "orderItemId", orderItemId));
            if (e.getStatus() != EscrowStatus.HELD) continue;
            if (intent.getShareId() != null) {
                SplitShares.refundItem(e, SplitShares.funders(intentRepository.findByOrderIdAndShareIdIsNotNull(intent.getOrderId())),
                        allocationRepository, provider, ledgerService, "refund to customer (hold confirm failed)");
            } else {
                ZeroPayment.refundItem(provider, new PaymentProvider.RefundRequest(intent.getProviderPaymentId(), e.getProviderItemRef(),
                        e.getChargedAmount(), e.getCurrency()));
                ledgerService.recordRefund(e.getOrderId(), e.getOrderItemId(), e.getChargedAmount(), e.getCurrency(), intent.getId(),
                        "refund to customer (hold confirm failed)");
            }
            e.setStatus(EscrowStatus.REFUNDED);
            e.setSettlementReason("CANCEL_REFUND");
            e.setRefundedAt(Instant.now());
            escrowRepository.saveAndFlush(e);
        }
        if (intent.getShareId() != null) {
            List<PaymentIntent> funders = SplitShares.funders(intentRepository.findByOrderIdAndShareIdIsNotNull(intent.getOrderId()));
            SplitShares.applyStatus(funders, EscrowService.deriveStatus(escrowRepository.findByOrderId(intent.getOrderId()).stream()
                    .map(EscrowItem::getStatus).toList()));
            funders.forEach(intentRepository::saveAndFlush);
            return;
        }
        intent.setStatus(EscrowService.deriveStatus(escrowRepository.findByPaymentIntentId(intent.getId()).stream()
                .map(EscrowItem::getStatus).toList()));
        intentRepository.saveAndFlush(intent);
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Split bill (SPLIT-BILL-CONTRACT.md section 3). Share intents are bound to (order, share, payer); escrow is funded once
    // every share is captured, through the same holdInEscrow as a single payment.
    // ---------------------------------------------------------------------------------------------------------------

    /** Outcome of {@link #repairSplitEscrow}. */
    public enum SplitRepair { FUNDED, ALREADY_FUNDED, INCOMPLETE }

    /**
     * Internal (package-booking): creates or returns the TEST-provider intent of one share for one payer. Idempotent per
     * (share, payer). A new payer supersedes other payers' unpaid intents of the share (they become CANCELLED).
     * 409 SHARE_ALREADY_PAID when another payer already paid the share, 409 SHARE_INTENT_CONFLICT for a different order or amount.
     */
    @Transactional
    public ShareIntentDtos.ShareIntentResponse createShareIntent(UUID orderId, ShareIntentDtos.ShareIntentRequest r) {
        List<PaymentIntent> ofShare = intentRepository.findByShareId(r.shareId());
        if (ofShare.stream().anyMatch(p -> !p.getOrderId().equals(orderId))) {
            throw new ConflictException("SHARE_INTENT_CONFLICT", "Share belongs to another order");
        }
        PaymentIntent existing = ofShare.stream().filter(p -> p.getCustomerId().equals(r.payerId())).findFirst().orElse(null);
        PaymentIntent paid = ofShare.stream().filter(SplitShares::captured).findFirst().orElse(null);
        if (paid != null) {
            if (paid == existing) return ShareIntentDtos.ShareIntentResponse.from(existing);
            throw new ConflictException("SHARE_ALREADY_PAID", "This share is already paid");
        }
        if (existing != null && existing.getStatus() != PaymentIntentStatus.CANCELLED) {
            if (existing.getAmount().compareTo(r.amount()) != 0 || !existing.getCurrency().equals(r.currency())) {
                throw new ConflictException("SHARE_INTENT_CONFLICT", "A share intent with another amount exists");
            }
            if (r.offset() != null && (existing.getShareOffset() == null || existing.getShareOffset().compareTo(r.offset()) != 0)) {
                existing.setShareOffset(r.offset());
                intentRepository.saveAndFlush(existing);
            }
            return ShareIntentDtos.ShareIntentResponse.from(existing);
        }

        OrderClient.OrderDto order = loadOrder(orderId);
        if (!"PENDING".equals(order.status())) {
            throw new BusinessRuleException("ORDER_NOT_PAYABLE", "Order is " + order.status() + ", it cannot be paid");
        }
        if (!order.currency().equals(r.currency())) {
            throw new BusinessRuleException("CURRENCY_MISMATCH", "Share currency differs from order currency");
        }
        if (r.amount().compareTo(order.totalAmount()) > 0) {
            throw new BusinessRuleException("SHARE_AMOUNT_INVALID", "Share amount exceeds the order total");
        }
        plan(order); // same validation as a single payment (commission rates, pricing), before any money moves

        for (PaymentIntent other : ofShare) {
            if (other != existing && (other.getStatus() == PaymentIntentStatus.REQUIRES_PAYMENT
                    || other.getStatus() == PaymentIntentStatus.FAILED)) {
                other.setStatus(PaymentIntentStatus.CANCELLED);
                intentRepository.saveAndFlush(other);
            }
        }
        PaymentIntent intent = existing;
        if (intent == null) {
            intent = new PaymentIntent();
            intent.setId(UUID.randomUUID());
            intent.setOrderId(orderId);
            intent.setShareId(r.shareId());
            intent.setCustomerId(r.payerId());
            intent.setProvider(provider.name());
            intent.setIdempotencyKey("share-intent-" + r.shareId() + "-" + r.payerId());
        }
        intent.setAmount(r.amount());
        intent.setCurrency(r.currency());
        intent.setShareOffset(r.offset());
        intent.setStatus(PaymentIntentStatus.REQUIRES_PAYMENT);
        intent.setFailureCode(null);
        return ShareIntentDtos.ShareIntentResponse.from(intentRepository.saveAndFlush(intent));
    }

    /**
     * Capture of a share intent (the caller is its payer, checked by confirm). Declined: FAILED, nothing else changes.
     * Approved: package-booking split paid call; when every share is captured the order's escrow is funded. If the paid call
     * (or the funding) fails the provider payment is cancelled and the local transaction rolls back, as for a single payment.
     */
    private IntentResponse confirmShare(UUID userId, PaymentIntent intent, String paymentToken) {
        OrderClient.OrderDto order = loadOrder(intent.getOrderId());
        if (!"PENDING".equals(order.status())) {
            throw new BusinessRuleException("ORDER_NOT_PAYABLE", "Order is " + order.status() + ", it cannot be paid");
        }
        boolean paidByOther = intentRepository.findByShareId(intent.getShareId()).stream()
                .anyMatch(p -> !p.getId().equals(intent.getId()) && SplitShares.captured(p));
        if (paidByOther) throw new ConflictException("SHARE_ALREADY_PAID", "This share is already paid");
        List<Plan> plans = plan(order);

        List<PaymentProvider.ItemAllocation> allocations = new ArrayList<>();
        List<ShareAllocation.Part> exact = null;
        if (intent.getShareOffset() != null) {
            // SPLIT-BILL-CONTRACT.md 7.1: the one exact allocation of this share's range over the items
            exact = exactAllocation(intent, order, plans);
            for (ShareAllocation.Part part : exact) {
                Plan p = plans.stream().filter(x -> x.item().orderItemId().equals(part.orderItemId())).findFirst().orElseThrow();
                allocations.add(new PaymentProvider.ItemAllocation(part.orderItemId(),
                        subMerchantKey(p.item().supplierOrganizationId()), part.amount(), part.supplier()));
            }
        } else {
            List<BigDecimal> parts = SplitShares.proRata(intent.getAmount(), plans.stream().map(p -> p.item().amount()).toList());
            for (int i = 0; i < plans.size(); i++) {
                Plan p = plans.get(i);
                BigDecimal part = parts.get(i);
                allocations.add(new PaymentProvider.ItemAllocation(p.item().orderItemId(), subMerchantKey(p.item().supplierOrganizationId()),
                        part, p.split().supplier().multiply(part).divide(p.item().amount(), 2, java.math.RoundingMode.DOWN)));
            }
        }
        PaymentProvider.AuthorizeResult result = provider.authorize(new PaymentProvider.AuthorizeRequest(
                intent.getId(), intent.getOrderId(), userId, intent.getAmount(), intent.getCurrency(), paymentToken,
                intent.getIdempotencyKey(), allocations));

        if (!result.success()) {
            intent.setStatus(PaymentIntentStatus.FAILED);
            intent.setFailureCode(result.failureCode());
            BusinessMetrics.increment("waylo.payments", "outcome", "failed");
            return IntentResponse.from(intentRepository.saveAndFlush(intent));
        }

        intent.setProviderPaymentId(result.providerPaymentId());
        intent.setStatus(PaymentIntentStatus.AUTHORIZED);
        intent.setFailureCode(null);
        intentRepository.saveAndFlush(intent);

        try {
            if (exact != null) storeAllocations(intent, exact, result.itemRefs());
            OrderClient.Envelope<OrderClient.OrderDto> paid = orderClient.markSharePaid(intent.getOrderId(), intent.getShareId(),
                    new OrderClient.SharePaidRequest(intent.getId(), userId));
            fundSplitIfComplete(intent.getOrderId(), order, paid == null || paid.data() == null ? null : paid.data().refundItemIds());
        } catch (RuntimeException e) {
            try {
                ZeroPayment.cancel(provider, result.providerPaymentId());
            } catch (RuntimeException cancelFailure) {
                log.error("Could not cancel provider payment {} after split paid-call failure, reconcile manually",
                        result.providerPaymentId(), cancelFailure);
            }
            throw e;
        }
        BusinessMetrics.increment("waylo.payments", "outcome", "confirmed");
        return IntentResponse.from(intent);
    }

    /**
     * 7.1 allocation of a share intent with an offset. 422 SHARE_OFFSET_INVALID unless 0 <= offset and offset + amount <= total.
     * Item values are the ones plan(order) computes for the escrow items: charged amount, supplier amount, platform cost.
     */
    private static List<ShareAllocation.Part> exactAllocation(PaymentIntent intent, OrderClient.OrderDto order, List<Plan> plans) {
        BigDecimal offset = intent.getShareOffset();
        if (offset.signum() < 0 || offset.stripTrailingZeros().scale() > 2
                || offset.add(intent.getAmount()).compareTo(order.totalAmount()) > 0) {
            throw new BusinessRuleException("SHARE_OFFSET_INVALID", "Share offset " + offset + " plus amount " + intent.getAmount()
                    + " is outside the order total " + order.totalAmount());
        }
        List<ShareAllocation.Item> items = plans.stream().map(p -> new ShareAllocation.Item(p.item().orderItemId(),
                p.item().amount(), p.split().supplier(), p.split().platformCost())).toList();
        return ShareAllocation.allocate(offset, intent.getAmount(), items);
    }

    /** One HELD allocation row per non-zero part, with the provider item ref returned for that item. */
    private void storeAllocations(PaymentIntent intent, List<ShareAllocation.Part> parts, java.util.Map<UUID, String> itemRefs) {
        Instant now = Instant.now();
        for (ShareAllocation.Part part : parts) {
            ShareItemAllocation row = new ShareItemAllocation();
            row.setId(UUID.randomUUID());
            row.setPaymentIntentId(intent.getId());
            row.setOrderId(intent.getOrderId());
            row.setOrderItemId(part.orderItemId());
            row.setAmount(part.amount());
            row.setSupplierAmount(part.supplier());
            row.setPlatformCost(part.platformCost());
            row.setProviderItemRef(itemRefs == null ? null : itemRefs.get(part.orderItemId()));
            row.setStatus(EscrowStatus.HELD);
            row.setCreatedAt(now);
            allocationRepository.save(row);
        }
    }

    /** Funds the order's escrow when the captured share intents cover the order total. Returns true when it funded now. */
    private boolean fundSplitIfComplete(UUID orderId, OrderClient.OrderDto order, List<UUID> refundItemIds) {
        List<PaymentIntent> funders = SplitShares.funders(intentRepository.findByOrderIdAndShareIdIsNotNull(orderId));
        if (funders.isEmpty() || SplitShares.total(funders).compareTo(order.totalAmount()) != 0) return false;
        PaymentIntent anchor = SplitShares.anchor(funders);
        holdInEscrow(anchor, plan(order), null, Instant.now(), funders);
        refundFailedItems(anchor, refundItemIds);
        return true;
    }

    /**
     * Reconciliation repair for a CONFIRMED split order whose escrow is missing (e.g. the last two shares were captured
     * concurrently and neither saw the other). Same booking as the capture path. Idempotent.
     */
    @Transactional
    public SplitRepair repairSplitEscrow(UUID orderId, OrderClient.OrderDto order) {
        if (!escrowRepository.findByOrderId(orderId).isEmpty()) return SplitRepair.ALREADY_FUNDED;
        return fundSplitIfComplete(orderId, order, null) ? SplitRepair.FUNDED : SplitRepair.INCOMPLETE;
    }

    /**
     * Internal (package-booking): split expired or cancelled before confirmation. Every captured share intent is refunded in
     * full (provider payment voided, intent REFUNDED); unpaid ones become CANCELLED. Nothing was booked to escrow or the ledger
     * yet, so there is nothing to reverse there. Idempotent. 422 SPLIT_ALREADY_FUNDED once the order's escrow exists (a
     * confirmed order is cancelled per item through /internal/escrow-items, which refunds pro rata).
     */
    @Transactional
    public List<ShareIntentDtos.ShareIntentResponse> refundShareIntents(UUID orderId) {
        if (!escrowRepository.findByOrderId(orderId).isEmpty()) {
            throw new BusinessRuleException("SPLIT_ALREADY_FUNDED",
                    "Order escrow is funded, cancel its items through the escrow cancellation flow");
        }
        List<ShareIntentDtos.ShareIntentResponse> out = new ArrayList<>();
        for (PaymentIntent p : intentRepository.findByOrderIdAndShareIdIsNotNull(orderId)) {
            PaymentIntent locked = intentRepository.findByIdForUpdate(p.getId()).orElse(p);
            refundShareInFull(locked);
            out.add(ShareIntentDtos.ShareIntentResponse.from(locked));
        }
        return out;
    }

    /** One share intent before funding: captured -> provider payment voided, REFUNDED; unpaid -> CANCELLED. Idempotent. */
    public void refundShareInFull(PaymentIntent p) {
        switch (p.getStatus()) {
            case AUTHORIZED -> {
                ZeroPayment.cancel(provider, p.getProviderPaymentId());
                p.setStatus(PaymentIntentStatus.REFUNDED);
                SplitShares.markRows(allocationRepository.findByPaymentIntentId(p.getId()), EscrowStatus.REFUNDED, Instant.now(),
                        allocationRepository);
                BusinessMetrics.increment("waylo.payment.refunds");
            }
            case REQUIRES_PAYMENT, FAILED -> p.setStatus(PaymentIntentStatus.CANCELLED);
            default -> { return; }
        }
        intentRepository.saveAndFlush(p);
    }

    @Transactional(readOnly = true)
    public OrderPaymentResponse getForOrder(UUID userId, UUID orderId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        PaymentIntent intent = intentRepository.findByOrderId(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("PaymentIntent", "orderId", orderId));
        requireOwner(userId, intent);
        List<CustomerEscrowItemView> items = escrowRepository.findByPaymentIntentId(intent.getId()).stream()
                .map(CustomerEscrowItemView::from).toList();
        return new OrderPaymentResponse(IntentResponse.from(intent), items);
    }

    /**
     * Today every vertical releases on REDEMPTION (QR scan): hotel, car, bus, and flights from the internal supplier.
     * TICKETING is for flights from an external supplier; no such supplier exists yet, so nothing yields it.
     */
    static ReleaseTrigger triggerFor(Vertical vertical) {
        return ReleaseTrigger.REDEMPTION;
    }

    private OrderClient.OrderDto loadOrder(UUID orderId) {
        OrderClient.OrderDto order = orderClient.getOrder(orderId).data();
        if (order == null) throw new ResourceNotFoundException("Order", "id", orderId);
        return order;
    }

    /** Validates the order items and resolves one commission snapshot per item. Any missing rate stops the payment (422). */
    private List<Plan> plan(OrderClient.OrderDto order) {
        if (order.items() == null || order.items().isEmpty()) {
            throw new BusinessRuleException("ORDER_EMPTY", "Order has no items");
        }
        Instant now = Instant.now();
        List<Plan> plans = new ArrayList<>();
        BigDecimal sum = BigDecimal.ZERO;
        for (OrderClient.OrderItemDto item : order.items()) {
            Vertical vertical = parseVertical(item.vertical());
            if (item.supplierOrganizationId() == null) {
                throw new BusinessRuleException("SUPPLIER_MISSING", "Order item " + item.orderItemId() + " has no supplier organization");
            }
            if (!order.currency().equals(item.currency())) {
                throw new BusinessRuleException("CURRENCY_MISMATCH", "Item currency differs from order currency");
            }
            if (item.amount() == null || item.amount().signum() < 0
                    || (item.amount().signum() == 0 && item.effectiveDiscount().compareTo(item.effectiveGross()) != 0)) {
                // BUS-COMPLIANCE 10.2: 0 only when the whole price is a discount (open-ticket coupon covering the ticket)
                throw new BusinessRuleException("INVALID_ITEM_AMOUNT", "Order item amount must be positive");
            }
            if (provider.requiresPayoutAccount()) {
                requireActivePayoutAccount(item.supplierOrganizationId());
            }
            BigDecimal rate = commissionService.resolveRate(vertical, item.supplierOrganizationId(), now);
            BigDecimal discount = item.effectiveDiscount();
            BigDecimal gross = item.effectiveGross();
            if (discount.signum() < 0 || gross.subtract(discount).compareTo(item.amount()) != 0) {
                throw new BusinessRuleException("ORDER_ITEM_PRICING_MISMATCH", "Order item gross - discount does not equal its amount");
            }
            if (discount.signum() > 0 && !"PLATFORM".equals(item.discountFundedBy()) && !"PARTNER".equals(item.discountFundedBy())) {
                throw new BusinessRuleException("ORDER_ITEM_PRICING_MISMATCH", "Discounted order item has no funding party");
            }
            plans.add(new Plan(item, vertical, rate,
                    CommissionService.splitWithDiscount(gross, discount, item.discountFundedBy(), rate)));
            sum = sum.add(item.amount()).add(item.effectiveServiceFee());
        }
        if (sum.compareTo(order.totalAmount()) != 0) {
            throw new BusinessRuleException("ORDER_TOTAL_MISMATCH", "Order total does not equal the sum of its items and service fees");
        }
        return plans;
    }

    private static Vertical parseVertical(String name) {
        try {
            return Vertical.valueOf(name);
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new BusinessRuleException("UNSUPPORTED_VERTICAL", "Unsupported order item vertical: " + name);
        }
    }

    private void requireActivePayoutAccount(UUID organizationId) {
        SupplierPayoutAccount acc = payoutAccountRepository.findByOrganizationId(organizationId).orElse(null);
        if (acc == null || acc.getStatus() != PayoutAccountStatus.ACTIVE) {
            throw new BusinessRuleException("PAYOUT_ACCOUNT_MISSING",
                    "Supplier " + organizationId + " has no active payout account");
        }
    }

    private String subMerchantKey(UUID organizationId) {
        return payoutAccountRepository.findByOrganizationId(organizationId)
                .map(SupplierPayoutAccount::getSubMerchantKey)
                .orElse("TEST-SUBMERCHANT-" + organizationId);
    }

    private static void requireCustomer(UUID userId, String role) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        if ("ADMIN".equals(role)) {
            throw new AccessDeniedException(AccessDeniedException.ADMIN_CANNOT_PURCHASE,
                    "Platform administrators cannot purchase, use a customer account");
        }
    }

    private static void requireOwner(UUID userId, PaymentIntent intent) {
        if (!intent.getCustomerId().equals(userId)) {
            throw new AccessDeniedException("Payment does not belong to the authenticated customer");
        }
    }
}
