package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
import com.waylo.paymentservice.domain.ShareItemAllocation;
import com.waylo.paymentservice.domain.SupplierPayoutAccount;
import com.waylo.paymentservice.domain.Vertical;
import com.waylo.paymentservice.dto.CancellationDtos.CancellationResult;
import com.waylo.paymentservice.dto.CancellationDtos.PolicyRequest;
import com.waylo.paymentservice.dto.EscrowItemResponse;
import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.exception.ResourceNotFoundException;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import com.waylo.paymentservice.repository.ShareItemAllocationRepository;
import com.waylo.paymentservice.repository.SupplierPayoutAccountRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Escrow item state machine: HELD -> RELEASED | REFUNDED (both terminal). Called only through /internal endpoints
 * (QR redemption, ticketing, cancellation flow). Repeating the same transition is idempotent, the opposite one is 422.
 */
@Service
public class EscrowService {

    private final EscrowItemRepository escrowRepository;
    private final PaymentIntentRepository intentRepository;
    private final SupplierPayoutAccountRepository payoutAccountRepository;
    private final LedgerService ledgerService;
    private final PaymentProvider provider;
    private final ShareItemAllocationRepository allocationRepository;

    public EscrowService(EscrowItemRepository escrowRepository,
                         PaymentIntentRepository intentRepository,
                         SupplierPayoutAccountRepository payoutAccountRepository,
                         LedgerService ledgerService,
                         PaymentProvider provider,
                         ShareItemAllocationRepository allocationRepository) {
        this.escrowRepository = escrowRepository;
        this.intentRepository = intentRepository;
        this.payoutAccountRepository = payoutAccountRepository;
        this.ledgerService = ledgerService;
        this.provider = provider;
        this.allocationRepository = allocationRepository;
    }

    @Transactional
    public EscrowItemResponse release(UUID orderItemId) {
        EscrowItem item = lock(orderItemId);
        return EscrowItemResponse.from(doRelease(item, item.getReleaseTrigger().name(), "release to supplier"));
    }

    private EscrowItem doRelease(EscrowItem item, String reason, String description) {
        if (item.getStatus() == EscrowStatus.RELEASED) return item;
        if (item.getStatus() == EscrowStatus.REFUNDED) {
            throw new BusinessRuleException("ESCROW_ALREADY_REFUNDED", "Escrow item was already refunded, it cannot be released");
        }
        PaymentIntent intent = lockIntent(item);
        String subMerchantKey = payoutAccountRepository.findByOrganizationId(item.getSupplierOrganizationId())
                .map(SupplierPayoutAccount::getSubMerchantKey)
                .orElse("TEST-SUBMERCHANT-" + item.getSupplierOrganizationId());

        List<ShareItemAllocation> rows = List.of();
        List<PaymentIntent> funders = List.of();
        if (intent.getShareId() != null) {
            funders = SplitShares.funders(intentRepository.findByOrderIdAndShareIdIsNotNull(item.getOrderId()));
            rows = SplitShares.rowsCovering(allocationRepository.findByOrderIdAndOrderItemId(item.getOrderId(), item.getOrderItemId()),
                    item.getChargedAmount(), funders);
        }
        if (!rows.isEmpty()) {
            // SPLIT-BILL-CONTRACT.md 7.2: every share payment releases its own part of the item, ledger group per row
            List<BigDecimal> withheldParts = withheldParts(item, rows);
            for (int i = 0; i < rows.size(); i++) {
                ShareItemAllocation row = rows.get(i);
                BigDecimal rowWithheld = withheldParts.get(i);
                PaymentIntent payer = SplitShares.funderOf(row, funders);
                ZeroPayment.releaseItem(provider, new PaymentProvider.ReleaseRequest(payer.getProviderPaymentId(), row.getProviderItemRef(),
                        subMerchantKey, row.getSupplierAmount(), row.commissionAmount().subtract(rowWithheld), item.getCurrency()));
                // IYZICO-CONTRACT.md 9.1: the row's share of the withheld tax is not commission
                ledgerService.recordRelease(item.getOrderId(), item.getOrderItemId(), row.getAmount(), row.getSupplierAmount(),
                        row.commissionAmount().subtract(rowWithheld), row.getPlatformCost(), rowWithheld, item.getCurrency(),
                        payer.getId(), description);
                // IYZICO-CONTRACT.md 4.2: the provider paid this part to the sub-merchant itself
                ledgerService.recordProviderSettlement(item.getOrderId(), item.getOrderItemId(), row.getProviderSettledAmount(),
                        item.getCurrency(), payer.getId());
            }
            SplitShares.markRows(rows, EscrowStatus.RELEASED, Instant.now(), allocationRepository);
        } else {
            ZeroPayment.releaseItem(provider, new PaymentProvider.ReleaseRequest(intent.getProviderPaymentId(), item.getProviderItemRef(),
                    subMerchantKey, item.getSupplierAmount(), item.getCommissionAmount(), item.getCurrency()));
            BigDecimal platformCost = "PLATFORM".equals(item.getDiscountFundedBy()) ? item.getDiscountAmount() : BigDecimal.ZERO;
            ledgerService.recordRelease(item.getOrderId(), item.getOrderItemId(), item.getChargedAmount(), item.getSupplierAmount(),
                    item.getCommissionAmount(), platformCost, item.getWithholdingTaxAmount(), item.getCurrency(), intent.getId(),
                    description);
            // IYZICO-CONTRACT.md 4.2: the provider paid this part to the sub-merchant itself (0 for TEST)
            ledgerService.recordProviderSettlement(item.getOrderId(), item.getOrderItemId(), item.getProviderSettledAmount(),
                    item.getCurrency(), intent.getId());
        }
        // BUS-COMPLIANCE 10.2: the discount was an open-ticket coupon: clear its liability instead of a marketing cost
        if (item.getOpenTicketSourceOrderId() != null && "PLATFORM".equals(item.getDiscountFundedBy())
                && item.getDiscountAmount() != null && item.getDiscountAmount().signum() > 0) {
            ledgerService.recordOpenTicketUse(item.getOpenTicketSourceOrderId(), item.getOrderItemId(), item.getDiscountAmount(),
                    item.getOpenTicketAmount(), item.getCurrency(), intent.getId());
        }
        item.setStatus(EscrowStatus.RELEASED);
        item.setSettlementReason(reason);
        item.setReleasedAt(Instant.now());
        escrowRepository.saveAndFlush(item);
        refreshIntentStatus(intent);
        return item;
    }

    @Transactional
    public EscrowItemResponse refund(UUID orderItemId) {
        return EscrowItemResponse.from(doRefund(lock(orderItemId), "refund to customer"));
    }

    private EscrowItem doRefund(EscrowItem item, String description) {
        if (item.getStatus() == EscrowStatus.REFUNDED) return item;
        if (item.getStatus() == EscrowStatus.RELEASED) {
            throw new BusinessRuleException("ESCROW_ALREADY_RELEASED", "Escrow item was already released to the supplier, it cannot be refunded here");
        }
        PaymentIntent intent = lockIntent(item);
        if (intent.getShareId() != null) {
            // split bill: back to every payer pro rata to the captured shares, ledger per intent
            SplitShares.refundItem(item, SplitShares.funders(intentRepository.findByOrderIdAndShareIdIsNotNull(item.getOrderId())),
                    allocationRepository, provider, ledgerService, description);
        } else {
            ZeroPayment.refundItem(provider, new PaymentProvider.RefundRequest(intent.getProviderPaymentId(), item.getProviderItemRef(),
                    item.getChargedAmount(), item.getCurrency()));
            ledgerService.recordRefund(item.getOrderId(), item.getOrderItemId(), item.getChargedAmount(), item.getCurrency(), intent.getId(), description);
        }
        item.setStatus(EscrowStatus.REFUNDED);
        item.setSettlementReason("CANCEL_REFUND");
        item.setRefundedAt(Instant.now());
        escrowRepository.saveAndFlush(item);
        refreshIntentStatus(intent);
        return item;
    }

    /** What a cancel would do right now. Read only, same evaluator as {@link #cancel}. */
    @Transactional(readOnly = true)
    public CancellationResult previewCancel(UUID orderItemId, PolicyRequest policy) {
        EscrowItem item = escrowRepository.findByOrderItemId(orderItemId)
                .orElseThrow(() -> new ResourceNotFoundException("EscrowItem", "orderItemId", orderItemId));
        if (item.getStatus() == EscrowStatus.HELD && item.getVertical() == Vertical.BUS) {
            BusOutcome b = busOutcome(policy, Instant.now());
            if (b == BusOutcome.DEPARTED) return result(item, CancellationEvaluator.Decision.NO_REFUND, false, "DEPARTED");
            if (b == BusOutcome.OPEN_TICKET) {
                // 12.22: a split order gets its money back instead of a coupon (same as cancel below)
                if (!intentRepository.findByOrderIdAndShareIdIsNotNull(item.getOrderId()).isEmpty()) {
                    return withPayers(item, result(item, CancellationEvaluator.Decision.FULL_REFUND, true, null));
                }
                return openTicketResult(item);
            }
        }
        if (item.getStatus() == EscrowStatus.HELD) {
            return withPayers(item, result(item, CancellationEvaluator.decide(policy.policy(), policy.freeHoursBefore(), policy.serviceStartAt(), Instant.now()), true, null));
        }
        return withPayers(item, settledResult(item));
    }

    /**
     * Customer cancel before QR scan. FULL_REFUND: HELD -> REFUNDED (charged net amount back to the customer).
     * NO_REFUND: HELD -> RELEASED (supplier share to the partner, commission kept). Repeating is idempotent and returns the
     * recorded outcome. An item released by redemption or ticketing is 422 ESCROW_ALREADY_RELEASED.
     */
    @Transactional
    public CancellationResult cancel(UUID orderItemId, PolicyRequest policy) {
        EscrowItem item = lock(orderItemId);
        if (item.getStatus() != EscrowStatus.HELD) {
            CancellationResult r = settledResult(item);
            if (!r.cancellable()) {
                throw new BusinessRuleException("ESCROW_ALREADY_RELEASED", "Escrow item was already released to the supplier, it cannot be cancelled");
            }
            return withPayers(item, r);
        }
        CancellationEvaluator.Decision d = CancellationEvaluator.decide(policy.policy(), policy.freeHoursBefore(), policy.serviceStartAt(), Instant.now());
        if (item.getVertical() == Vertical.BUS) {
            BusOutcome b = busOutcome(policy, Instant.now());
            if (b == BusOutcome.DEPARTED) {
                throw new BusinessRuleException("BUS_DEPARTED", "The bus has departed, the ticket cannot be cancelled");
            }
            if (b == BusOutcome.OPEN_TICKET) {
                if (lockIntent(item).getShareId() != null) {
                    // split bill: no single payer to own the coupon, the customers get their money back instead
                    doRefund(item, "refund to customer (late bus cancellation, split bill)");
                    return withPayers(item, result(item, CancellationEvaluator.Decision.FULL_REFUND, true, null));
                }
                doOpenTicket(item);
                return openTicketResult(item);
            }
        }
        if (d == CancellationEvaluator.Decision.FULL_REFUND) {
            doRefund(item, "refund to customer (cancellation)");
        } else {
            doRelease(item, "CANCEL_NO_REFUND", "release to supplier (non-refundable cancellation)");
        }
        return withPayers(item, result(item, d, true, null));
    }

    /** PERSONA-FIXES-CONTRACT.md 12.11: a refund of a split order item carries every payer's part. */
    private CancellationResult withPayers(EscrowItem item, CancellationResult r) {
        if (!"REFUND".equals(r.outcome()) || r.refundAmount() == null || r.refundAmount().signum() <= 0) return r;
        List<PaymentIntent> funders = SplitShares.funders(intentRepository.findByOrderIdAndShareIdIsNotNull(item.getOrderId()));
        return funders.isEmpty() ? r : r.withPayerRefunds(SplitShares.payerRefunds(item, funders, allocationRepository));
    }

    /** Voucher window ended without a scan: HELD -> RELEASED to the partner. Already settled items are returned unchanged. */
    @Transactional
    public CancellationResult noShow(UUID orderItemId) {
        EscrowItem item = lock(orderItemId);
        if (item.getStatus() == EscrowStatus.HELD) {
            doRelease(item, "NO_SHOW", "release to supplier (no-show)");
        }
        return settledResult(item);
    }

    private CancellationResult settledResult(EscrowItem item) {
        if (item.getStatus() == EscrowStatus.REFUNDED) {
            return result(item, CancellationEvaluator.Decision.FULL_REFUND, true, null);
        }
        if ("CANCEL_OPEN_TICKET".equals(item.getSettlementReason())) return openTicketResult(item);
        boolean viaCancel = "CANCEL_NO_REFUND".equals(item.getSettlementReason());
        return result(item, CancellationEvaluator.Decision.NO_REFUND, viaCancel, viaCancel ? null : "ALREADY_RELEASED");
    }

    /** Bus cancellation (BUS-COMPLIANCE-CONTRACT.md section 5, Karayolu Taşıma Yön. md. 36/8). */
    enum BusOutcome { REFUND, OPEN_TICKET, DEPARTED }

    /**
     * Before the policy deadline (12 h before the boarding stop): full refund. Later, until departure: open ticket.
     * From departure on: no cancellation. A FREE_CANCELLATION policy (company cancelled the trip) refunds until departure.
     */
    static BusOutcome busOutcome(PolicyRequest policy, Instant now) {
        if (policy.serviceStartAt() != null && !now.isBefore(policy.serviceStartAt())) return BusOutcome.DEPARTED;
        CancellationEvaluator.Decision d = CancellationEvaluator.decide(policy.policy(), policy.freeHoursBefore(), policy.serviceStartAt(), now);
        return d == CancellationEvaluator.Decision.FULL_REFUND ? BusOutcome.REFUND : BusOutcome.OPEN_TICKET;
    }

    /** HELD -> RELEASED with reason CANCEL_OPEN_TICKET: the whole charged amount goes to the platform, nothing to the supplier. */
    private void doOpenTicket(EscrowItem item) {
        PaymentIntent intent = lockIntent(item);
        String subMerchantKey = provider.requiresPayoutAccount()
                // IYZICO-CONTRACT.md 4.5: the platform keeps the whole charge, the item moves to Waylo's own sub-merchant
                ? PaymentProvider.PLATFORM_SUB_MERCHANT
                : payoutAccountRepository.findByOrganizationId(item.getSupplierOrganizationId())
                .map(SupplierPayoutAccount::getSubMerchantKey)
                .orElse("TEST-SUBMERCHANT-" + item.getSupplierOrganizationId());
        ZeroPayment.releaseItem(provider, new PaymentProvider.ReleaseRequest(intent.getProviderPaymentId(), item.getProviderItemRef(),
                subMerchantKey, BigDecimal.ZERO.setScale(2), item.getChargedAmount(), item.getCurrency()));
        ledgerService.recordOpenTicket(item.getOrderId(), item.getOrderItemId(), item.getChargedAmount(), item.getCurrency(), intent.getId());
        // IYZICO-CONTRACT.md 9.1: the partner is never paid for this item, so its capture snapshot is not withheld. Nothing was
        // booked to WITHHOLDING_TAX_PAYABLE (that happens only at a partner release); mark it reversed so no report counts it.
        if (item.getWithholdingTaxAmount() != null && item.getWithholdingTaxAmount().signum() > 0 && item.getWithholdingReversedAt() == null) {
            item.setWithholdingReversedAt(Instant.now());
        }
        item.setProviderSettledAmount(BigDecimal.ZERO.setScale(2));
        item.setStatus(EscrowStatus.RELEASED);
        item.setSettlementReason("CANCEL_OPEN_TICKET");
        item.setReleasedAt(Instant.now());
        escrowRepository.saveAndFlush(item);
        refreshIntentStatus(intent);
    }

    /** outcome OPEN_TICKET: no money back, chargedAmount is the coupon value; supplier and commission shares are zero. */
    private static CancellationResult openTicketResult(EscrowItem item) {
        BigDecimal zero = BigDecimal.ZERO.setScale(2);
        return new CancellationResult(item.getOrderItemId(), "OPEN_TICKET", true, null, item.getChargedAmount(), zero,
                zero, zero, item.getCurrency(), item.getStatus());
    }

    private static CancellationResult result(EscrowItem item, CancellationEvaluator.Decision d, boolean cancellable, String blocked) {
        boolean refund = d == CancellationEvaluator.Decision.FULL_REFUND;
        return new CancellationResult(item.getOrderItemId(), refund ? "REFUND" : "NO_REFUND", cancellable, blocked,
                item.getChargedAmount(), refund ? item.getChargedAmount() : BigDecimal.ZERO.setScale(2),
                refund ? BigDecimal.ZERO.setScale(2) : item.getSupplierAmount(),
                refund ? BigDecimal.ZERO.setScale(2) : item.getCommissionAmount(), item.getCurrency(), item.getStatus());
    }

    /** Derives the intent status from its items. Mixed terminal outcomes count as PARTIALLY_REFUNDED. */
    static PaymentIntentStatus deriveStatus(List<EscrowStatus> items) {
        long held = items.stream().filter(s -> s == EscrowStatus.HELD).count();
        long released = items.stream().filter(s -> s == EscrowStatus.RELEASED).count();
        long refunded = items.stream().filter(s -> s == EscrowStatus.REFUNDED).count();
        if (held == 0) {
            if (refunded == 0) return PaymentIntentStatus.RELEASED;
            if (released == 0) return PaymentIntentStatus.REFUNDED;
            return PaymentIntentStatus.PARTIALLY_REFUNDED;
        }
        if (released > 0) return PaymentIntentStatus.PARTIALLY_RELEASED;
        if (refunded > 0) return PaymentIntentStatus.PARTIALLY_REFUNDED;
        return PaymentIntentStatus.AUTHORIZED;
    }

    private void refreshIntentStatus(PaymentIntent intent) {
        if (intent.getShareId() != null) {
            // split bill: the order's items are funded by all captured share intents together
            List<PaymentIntent> funders = SplitShares.funders(intentRepository.findByOrderIdAndShareIdIsNotNull(intent.getOrderId()));
            SplitShares.applyStatus(funders, escrowRepository.findByOrderId(intent.getOrderId()), allocationRepository);
            funders.forEach(intentRepository::saveAndFlush);
            return;
        }
        List<EscrowStatus> statuses = escrowRepository.findByPaymentIntentId(intent.getId()).stream()
                .map(EscrowItem::getStatus).toList();
        intent.setStatus(deriveStatus(statuses));
        intentRepository.saveAndFlush(intent);
    }

    private EscrowItem lock(UUID orderItemId) {
        return escrowRepository.findByOrderItemIdForUpdate(orderItemId)
                .orElseThrow(() -> new ResourceNotFoundException("EscrowItem", "orderItemId", orderItemId));
    }

    /**
     * fox 08.12: a DUFFEL ticket issued after an unknown first outcome leaves escrow in one step to SUPPLIER_SETTLEMENT (no
     * commission, no partner payout; DUFFEL-ADAPTER-CONTRACT.md 4). Idempotent: an already settled item is returned as is.
     */
    @Transactional
    public EscrowItemResponse settleTicketed(UUID orderItemId) {
        return settleTicketed(orderItemId, null);
    }

    /**
     * SEAT-MAP-CONTRACT.md 6.3: seatAmount = TRY hold price of the Duffel seats the airline refused (null/0: none). The
     * customer gets the seats' share of the charged amount back (seat x charged / gross, DOWN) by a partial provider refund
     * of the item before the release; only the rest is settled to SUPPLIER_SETTLEMENT. Idempotent: RELEASED returns as is.
     */
    @Transactional
    public EscrowItemResponse settleTicketed(UUID orderItemId, BigDecimal seatAmount) {
        EscrowItem item = lock(orderItemId);
        if (item.getStatus() == EscrowStatus.RELEASED) return EscrowItemResponse.from(item);
        if (item.getStatus() == EscrowStatus.REFUNDED) {
            throw new BusinessRuleException("ESCROW_ALREADY_REFUNDED", "Escrow item was already refunded, it cannot be settled");
        }
        PaymentIntent intent = lockIntent(item);
        if (intent.getShareId() != null) {
            settleSplitToPaidSupplier(item, seatAmount);
            escrowRepository.saveAndFlush(item);
            refreshIntentStatus(intent);
            return EscrowItemResponse.from(item);
        }
        settleToPaidSupplier(provider, ledgerService, intent, item, seatAmount);
        escrowRepository.saveAndFlush(item);
        refreshIntentStatus(intent);
        return EscrowItemResponse.from(item);
    }

    /** The customer's share of refused seats: seat x charged / gross, rounded DOWN, at most the charged amount. */
    static BigDecimal seatRefund(EscrowItem item, BigDecimal seatAmount) {
        BigDecimal charged = item.getChargedAmount();
        if (seatAmount == null || seatAmount.signum() <= 0 || charged == null || charged.signum() <= 0) {
            return BigDecimal.ZERO.setScale(2);
        }
        BigDecimal gross = item.getGrossAmount() == null || item.getGrossAmount().signum() <= 0 ? charged : item.getGrossAmount();
        return seatAmount.multiply(charged).divide(gross, 2, java.math.RoundingMode.DOWN).min(charged)
                .setScale(2, java.math.RoundingMode.DOWN);
    }

    /**
     * PERSONA-FIXES-CONTRACT.md 12.21: a ticketed DUFFEL item of a split order is settled per allocation row (each share
     * payment on its own item ref, ledger per intent); refused seats are refunded pro rata to the rows. Without complete rows
     * 422 SPLIT_REFUND_UNSUPPORTED as before. The caller saves the item.
     */
    private void settleSplitToPaidSupplier(EscrowItem item, BigDecimal seatAmount) {
        List<PaymentIntent> funders = SplitShares.funders(intentRepository.findByOrderIdAndShareIdIsNotNull(item.getOrderId()));
        List<ShareItemAllocation> rows = SplitShares.rowsCovering(
                allocationRepository.findByOrderIdAndOrderItemId(item.getOrderId(), item.getOrderItemId()), item.getChargedAmount(), funders);
        if (rows.isEmpty()) {
            throw new BusinessRuleException("SPLIT_REFUND_UNSUPPORTED", "A split order item cannot be settled to a paid supplier");
        }
        BigDecimal refund = seatRefund(item, seatAmount);
        List<BigDecimal> refunds = refund.signum() > 0
                ? SplitShares.proRata(refund, rows.stream().map(ShareItemAllocation::getAmount).toList())
                : rows.stream().map(r -> BigDecimal.ZERO.setScale(2)).toList();
        for (int k = 0; k < rows.size(); k++) {
            ShareItemAllocation row = rows.get(k);
            PaymentIntent payer = SplitShares.funderOf(row, funders);
            BigDecimal part = refunds.get(k);
            if (part.signum() > 0) {
                ZeroPayment.refundItem(provider, new PaymentProvider.RefundRequest(payer.getProviderPaymentId(),
                        row.getProviderItemRef(), part, item.getCurrency()));
                ledgerService.recordSupplierSettlementWithRefund(item.getOrderId(), item.getOrderItemId(), row.getAmount(), part,
                        item.getCurrency(), payer.getId());
            } else {
                ledgerService.recordSupplierSettlement(item.getOrderId(), item.getOrderItemId(), row.getAmount(), item.getCurrency(),
                        payer.getId());
            }
            ZeroPayment.releaseItem(provider, new PaymentProvider.ReleaseRequest(payer.getProviderPaymentId(), row.getProviderItemRef(),
                    "WAYLO-PLATFORM", BigDecimal.ZERO.setScale(2), row.getAmount().subtract(part), item.getCurrency()));
        }
        SplitShares.markRows(rows, EscrowStatus.RELEASED, Instant.now(), allocationRepository);
        item.setSeatRefundAmount(refund);
        item.setStatus(EscrowStatus.RELEASED);
        item.setSettlementReason("TICKETING");
        item.setReleasedAt(Instant.now());
    }

    /**
     * HELD ticketed DUFFEL item -> RELEASED to SUPPLIER_SETTLEMENT; with refused seats the refund goes first (provider item
     * refund, ledger CUSTOMER_REFUND) and the release carries the rest. The caller saves the item.
     */
    static void settleToPaidSupplier(PaymentProvider provider, LedgerService ledgerService, PaymentIntent intent,
                                     EscrowItem item, BigDecimal seatAmount) {
        BigDecimal refund = seatRefund(item, seatAmount);
        if (refund.signum() > 0) {
            ZeroPayment.refundItem(provider, new PaymentProvider.RefundRequest(intent.getProviderPaymentId(),
                    item.getProviderItemRef(), refund, item.getCurrency()));
        }
        BigDecimal settled = item.getChargedAmount().subtract(refund);
        ZeroPayment.releaseItem(provider, new PaymentProvider.ReleaseRequest(intent.getProviderPaymentId(), item.getProviderItemRef(),
                "WAYLO-PLATFORM", BigDecimal.ZERO.setScale(2), settled, item.getCurrency()));
        if (refund.signum() > 0) {
            ledgerService.recordSupplierSettlementWithRefund(item.getOrderId(), item.getOrderItemId(), item.getChargedAmount(),
                    refund, item.getCurrency(), intent.getId());
        } else {
            ledgerService.recordSupplierSettlement(item.getOrderId(), item.getOrderItemId(), item.getChargedAmount(),
                    item.getCurrency(), intent.getId());
        }
        item.setSeatRefundAmount(refund);
        item.setStatus(EscrowStatus.RELEASED);
        item.setSettlementReason("TICKETING");
        item.setReleasedAt(Instant.now());
    }

    /**
     * DUFFEL-ADAPTER-CONTRACT.md 3.5 and 4: refund of a cancelled DUFFEL ticket, at most what was charged for the item.
     * Provider refund plus DR SUPPLIER_SETTLEMENT / CR CUSTOMER_REFUND. Idempotent per item. Split orders: not supported.
     */
    @Transactional
    public BigDecimal refundSettled(UUID orderItemId, BigDecimal amount) {
        EscrowItem item = lock(orderItemId);
        if (item.getStatus() != EscrowStatus.RELEASED || !"TICKETING".equals(item.getSettlementReason())) {
            throw new BusinessRuleException("ESCROW_NOT_SETTLED", "Only a ticketed paid-supplier item can be refunded this way");
        }
        if (ledgerService.supplierSettlementRefunded(item.getOrderId(), item.getOrderItemId())) return BigDecimal.ZERO.setScale(2);
        // a refused seat was already refunded at settlement: the rest of the charged amount is the cap
        BigDecimal cap = item.getChargedAmount().subtract(item.getSeatRefundAmount());
        BigDecimal refund = amount == null ? BigDecimal.ZERO : amount.min(cap).setScale(2, java.math.RoundingMode.DOWN);
        if (refund.signum() <= 0) return BigDecimal.ZERO.setScale(2);
        PaymentIntent intent = lockIntent(item);
        if (intent.getShareId() != null) {
            throw new BusinessRuleException("SPLIT_REFUND_UNSUPPORTED", "A split order item cannot be refunded by airline quote yet");
        }
        // IYZICO-CONTRACT.md 4.3: the item was approved at ticketing; iyzico disapproves first, a refusal goes to an admin
        if (!ReleasedRefunds.refund(provider, new PaymentProvider.RefundRequest(intent.getProviderPaymentId(), item.getProviderItemRef(),
                refund, item.getCurrency()))) {
            item.setRefundNeedsAdmin(true);
            escrowRepository.saveAndFlush(item);
            return BigDecimal.ZERO.setScale(2);
        }
        ledgerService.recordSupplierSettlementRefund(item.getOrderId(), item.getOrderItemId(), refund, item.getCurrency(), intent.getId());
        item.setRefundedAt(Instant.now());
        reverseWithholdingIfSameMonth(item, intent.getId(), item.getRefundedAt());
        escrowRepository.saveAndFlush(item);
        return refund;
    }

    /**
     * IYZICO-CONTRACT.md 9.1: the item's withheld tax spread over its split rows pro rata to the row amounts (DOWN), the last
     * row takes the rest, so the rows add up to the snapshot exactly.
     */
    static List<BigDecimal> withheldParts(EscrowItem item, List<ShareItemAllocation> rows) {
        BigDecimal total = item.getWithholdingTaxAmount() == null ? BigDecimal.ZERO : item.getWithholdingTaxAmount();
        BigDecimal charged = item.getChargedAmount();
        List<BigDecimal> out = new java.util.ArrayList<>();
        BigDecimal used = BigDecimal.ZERO;
        for (int i = 0; i < rows.size(); i++) {
            BigDecimal part;
            if (total.signum() <= 0 || charged == null || charged.signum() <= 0) {
                part = BigDecimal.ZERO.setScale(2);
            } else if (i == rows.size() - 1) {
                part = total.subtract(used);
            } else {
                part = total.multiply(rows.get(i).getAmount()).divide(charged, 2, java.math.RoundingMode.DOWN);
            }
            used = used.add(part);
            out.add(part);
        }
        return out;
    }

    /**
     * IYZICO-CONTRACT.md 9.1: a released item refunded in its release month (Europe/Istanbul) reverses its withheld tax
     * once; a later month is not corrected. Callers of a released-item refund call this after the refund.
     */
    void reverseWithholdingIfSameMonth(EscrowItem item, UUID correlationId, Instant refundAt) {
        if (!WithholdingTaxService.reversible(item, refundAt)) return;
        ledgerService.recordWithholdingReversal(item.getOrderId(), item.getOrderItemId(), item.getWithholdingTaxAmount(),
                item.getCurrency(), correlationId);
        item.setWithholdingReversedAt(refundAt);
    }

    private PaymentIntent lockIntent(EscrowItem item) {
        return intentRepository.findByIdForUpdate(item.getPaymentIntentId())
                .orElseThrow(() -> new ResourceNotFoundException("PaymentIntent", "id", item.getPaymentIntentId()));
    }
}
