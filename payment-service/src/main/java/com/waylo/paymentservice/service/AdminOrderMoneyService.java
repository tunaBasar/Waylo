package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.domain.LedgerAccount;
import com.waylo.paymentservice.domain.LedgerEntry;
import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
import com.waylo.paymentservice.dto.AdminOrderMoneyResponse;
import com.waylo.paymentservice.dto.LedgerResponse;
import com.waylo.paymentservice.exception.ConflictException;
import com.waylo.paymentservice.exception.OrderNotFoundException;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import com.waylo.paymentservice.repository.LedgerEntryRepository;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * PERSONA-FIXES-CONTRACT 10.2: one order's money (payments, items, totals, ledger) for Waylo's staff. Read only, it never
 * changes a balance. Item parts come from escrow_items, collected from payment_intents; the order level service fee and the
 * refunds that have no escrow state of their own (service fee refund, refund after a paid-supplier settlement) come from the
 * order's ledger.
 */
@Service
public class AdminOrderMoneyService {

    public static final String NOT_FOUND = "ORDER_NOT_FOUND";
    public static final String AMBIGUOUS = "ORDER_CODE_AMBIGUOUS";
    private static final Pattern CODE = Pattern.compile("^[0-9a-f]{8}$");
    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2);
    /** The customer's money was taken (and possibly given back later). */
    private static final Set<PaymentIntentStatus> CAPTURED = EnumSet.of(PaymentIntentStatus.AUTHORIZED,
            PaymentIntentStatus.PARTIALLY_RELEASED, PaymentIntentStatus.RELEASED, PaymentIntentStatus.REFUNDED,
            PaymentIntentStatus.PARTIALLY_REFUNDED);

    private final PaymentIntentRepository intentRepository;
    private final EscrowItemRepository escrowRepository;
    private final LedgerEntryRepository ledgerRepository;

    public AdminOrderMoneyService(PaymentIntentRepository intentRepository, EscrowItemRepository escrowRepository,
                                  LedgerEntryRepository ledgerRepository) {
        this.intentRepository = intentRepository;
        this.escrowRepository = escrowRepository;
        this.ledgerRepository = ledgerRepository;
    }

    /** Full order id or the 8 character code every screen shows. 404 ORDER_NOT_FOUND, 409 ORDER_CODE_AMBIGUOUS. */
    @Transactional(readOnly = true)
    public UUID resolve(String idOrCode) {
        String v = idOrCode == null ? "" : idOrCode.trim().toLowerCase(Locale.ROOT);
        if (v.startsWith("#")) v = v.substring(1);
        try {
            if (v.length() == 36) return UUID.fromString(v);
        } catch (IllegalArgumentException ignored) {
            throw notFound();
        }
        if (!CODE.matcher(v).matches()) throw notFound();
        List<String> ids = intentRepository.findOrderIdsByPrefix(v + "%");
        if (ids.isEmpty()) throw notFound();
        if (ids.size() > 1) {
            throw new ConflictException(AMBIGUOUS, "Bu kod birden fazla siparişe uyuyor, tam numarayı girin.", Map.of("orderIds", ids));
        }
        return UUID.fromString(ids.get(0));
    }

    @Transactional(readOnly = true)
    public AdminOrderMoneyResponse money(String idOrCode) {
        UUID orderId = resolve(idOrCode);
        List<PaymentIntent> intents = intentRepository.findByOrderIdOrderByCreatedAtAsc(orderId);
        List<EscrowItem> items = escrowRepository.findByOrderId(orderId);
        List<LedgerEntry> ledger = ledgerRepository.findByOrderIdOrderByOccurredAtAscEntryIdAsc(orderId);
        if (intents.isEmpty() && items.isEmpty()) throw notFound();
        return build(orderId, intents, items, ledger);
    }

    static AdminOrderMoneyResponse build(UUID orderId, List<PaymentIntent> intents, List<EscrowItem> items, List<LedgerEntry> ledger) {
        List<AdminOrderMoneyResponse.Payment> payments = intents.stream().map(p -> {
            BigDecimal paymentRefunded = voidedBeforeFunding(p, items, ledger) ? p.getAmount()
                    : sum(ledger, p.getId(), LedgerAccount.CUSTOMER_REFUND, true).subtract(sum(ledger, p.getId(), LedgerAccount.CUSTOMER_REFUND, false));
            return new AdminOrderMoneyResponse.Payment(
                p.getId(), p.getCustomerId(), p.getShareId() != null, p.getProvider(), shownStatus(p, paymentRefunded, ledger), p.getAmount(),
                sum(ledger, p.getId(), LedgerAccount.PLATFORM_SERVICE_FEE, true),
                paymentRefunded,
                p.getCurrency() == null ? null : p.getCurrency().trim(), p.getCreatedAt(), p.getUpdatedAt());
        }).toList();

        BigDecimal collected = intents.stream().filter(p -> CAPTURED.contains(p.getStatus()))
                .map(PaymentIntent::getAmount).reduce(ZERO, BigDecimal::add);
        BigDecimal refunded = ZERO, commission = ZERO, withholding = ZERO, supplier = ZERO, held = ZERO, openTicket = ZERO,
                settlement = ZERO, platformDiscount = ZERO;
        for (EscrowItem e : items) {
            BigDecimal charged = nz(e.getChargedAmount());
            if (e.getStatus() == EscrowStatus.HELD) {
                held = held.add(charged);
            } else if (e.getStatus() == EscrowStatus.REFUNDED) {
                refunded = refunded.add(charged);
            } else if ("CANCEL_OPEN_TICKET".equals(e.getSettlementReason())) {
                openTicket = openTicket.add(charged);
            } else if ("TICKETING".equals(e.getSettlementReason())) {
                refunded = refunded.add(e.getSeatRefundAmount());
                settlement = settlement.add(charged.subtract(e.getSeatRefundAmount()));
            } else {
                // release: charged + platform-funded discount = supplier share + stopaj + commission (LedgerService.recordRelease)
                commission = commission.add(nz(e.getCommissionAmount()));
                supplier = supplier.add(nz(e.getSupplierAmount()));
                BigDecimal withheld = nz(e.getWithholdingTaxAmount());
                if (e.getWithholdingReversedAt() != null) refunded = refunded.add(withheld);
                else withholding = withholding.add(withheld);
                if ("PLATFORM".equals(e.getDiscountFundedBy())) platformDiscount = platformDiscount.add(nz(e.getDiscountAmount()));
            }
        }
        BigDecimal feeBooked = sum(ledger, null, LedgerAccount.PLATFORM_SERVICE_FEE, true);
        BigDecimal feeRefunded = sum(ledger, null, LedgerAccount.PLATFORM_SERVICE_FEE, false);
        BigDecimal settlementRefunded = sum(ledger, null, LedgerAccount.SUPPLIER_SETTLEMENT, false);
        // 12.13: a payment voided before funding (REFUNDED, no escrow, no ledger) was collected and went back in full
        BigDecimal voided = intents.stream().filter(p -> voidedBeforeFunding(p, items, ledger))
                .map(PaymentIntent::getAmount).reduce(ZERO, BigDecimal::add);
        // D145 follow-up: shares of an open split wait on their own account; an unfunded split's refunds come from it
        BigDecimal splitPending = sum(ledger, null, LedgerAccount.SPLIT_SHARE_PENDING, true).subtract(sum(ledger, null, LedgerAccount.SPLIT_SHARE_PENDING, false));
        java.util.Set<UUID> pendingRefundGroups = ledger.stream().filter(e -> e.getAccount() == LedgerAccount.SPLIT_SHARE_PENDING
                && nz(e.getDebitAmount()).signum() > 0).map(LedgerEntry::getGroupId).collect(java.util.stream.Collectors.toSet());
        BigDecimal splitRefunded = ledger.stream().filter(e -> e.getAccount() == LedgerAccount.CUSTOMER_REFUND && pendingRefundGroups.contains(e.getGroupId()))
                .map(e -> nz(e.getCreditAmount())).reduce(ZERO, BigDecimal::add);
        refunded = refunded.add(feeRefunded).add(settlementRefunded).add(voided).add(splitRefunded);
        settlement = settlement.subtract(settlementRefunded);
        BigDecimal serviceFee = feeBooked.subtract(feeRefunded);

        var totals = new AdminOrderMoneyResponse.Totals(collected, refunded, commission, withholding, supplier, serviceFee, held,
                openTicket, settlement, platformDiscount, splitPending);
        BigDecimal parts = refunded.add(commission).add(withholding).add(supplier).add(serviceFee).add(held).add(openTicket)
                .add(settlement).subtract(platformDiscount).add(splitPending);
        BigDecimal difference = collected.subtract(parts);
        String currency = intents.isEmpty() ? (items.isEmpty() ? null : items.get(0).getCurrency())
                : intents.get(0).getCurrency();
        return new AdminOrderMoneyResponse(orderId, currency == null ? null : currency.trim(), payments,
                items.stream().map(AdminOrderMoneyService::item).toList(), totals, difference.signum() == 0, difference,
                ledger.stream().map(LedgerResponse.Entry::from).toList());
    }

    /** 12.13: REFUNDED with no escrow item and no ledger entry of its own: the provider payment was voided before funding. */
    static boolean voidedBeforeFunding(PaymentIntent p, List<EscrowItem> items, List<LedgerEntry> ledger) {
        return p.getStatus() == PaymentIntentStatus.REFUNDED
                && items.stream().noneMatch(e -> p.getId().equals(e.getPaymentIntentId()))
                && ledger.stream().noneMatch(e -> p.getId().equals(e.getCorrelationId()));
    }

    /**
     * 12.14: "partly refunded" only when money of this payment went back. A split payment that got the order's status
     * from items it did not pay shows what its own ledger says: still held, partly released or released.
     */
    static PaymentIntentStatus shownStatus(PaymentIntent p, BigDecimal refunded, List<LedgerEntry> ledger) {
        if (p.getStatus() != PaymentIntentStatus.PARTIALLY_REFUNDED || refunded.signum() != 0) return p.getStatus();
        BigDecimal in = sum(ledger, p.getId(), LedgerAccount.CUSTOMER_FUNDS_HELD, true);
        BigDecimal out = sum(ledger, p.getId(), LedgerAccount.CUSTOMER_FUNDS_HELD, false);
        if (in.compareTo(out) <= 0) return out.signum() > 0 ? PaymentIntentStatus.RELEASED : p.getStatus();
        return out.signum() > 0 ? PaymentIntentStatus.PARTIALLY_RELEASED : PaymentIntentStatus.AUTHORIZED;
    }

    private static AdminOrderMoneyResponse.Item item(EscrowItem e) {
        return new AdminOrderMoneyResponse.Item(e.getOrderItemId(), e.getPaymentIntentId(), e.getVertical(),
                e.getSupplierOrganizationId(), e.getGrossAmount(), e.getChargedAmount(), e.getCommissionRate(), e.getCommissionAmount(),
                PartnerEarningsService.effectiveWithholding(e), e.getSupplierAmount(), e.getStatus(), e.getSettlementReason(),
                e.getHeldAt(), e.getReleasedAt(), e.getRefundedAt(), e.getWithholdingBase(), e.getWithholdingRate());
    }

    /** Credits (credit=true) or debits of one account, of one intent (correlation) or of the whole order (null). */
    private static BigDecimal sum(List<LedgerEntry> ledger, UUID correlationId, LedgerAccount account, boolean credit) {
        return ledger.stream().filter(e -> e.getAccount() == account
                        && (correlationId == null || correlationId.equals(e.getCorrelationId())))
                .map(e -> nz(credit ? e.getCreditAmount() : e.getDebitAmount()))
                .reduce(ZERO, BigDecimal::add);
    }

    private static BigDecimal nz(BigDecimal v) { return v == null ? ZERO : v; }

    private static OrderNotFoundException notFound() {
        return new OrderNotFoundException(NOT_FOUND, "Bu numarayla sipariş bulunamadı.");
    }
}
