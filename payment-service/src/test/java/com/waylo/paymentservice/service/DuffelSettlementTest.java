package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.domain.LedgerAccount;
import com.waylo.paymentservice.domain.LedgerEntry;
import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.dto.IntentResponse;
import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.provider.TestPaymentProvider;
import com.waylo.paymentservice.repository.CommissionRateRepository;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import com.waylo.paymentservice.repository.LedgerEntryRepository;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import com.waylo.paymentservice.repository.SupplierPayoutAccountRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * DUFFEL-ADAPTER-CONTRACT.md 4: a ticketed DUFFEL item leaves escrow in one step to SUPPLIER_SETTLEMENT without commission,
 * a refund after an airline quote goes SUPPLIER_SETTLEMENT -> CUSTOMER_REFUND, and a failed ticket refunds the fee (D81).
 */
@ExtendWith(MockitoExtension.class)
class DuffelSettlementTest {

    @Mock PaymentIntentRepository intents;
    @Mock EscrowItemRepository escrows;
    @Mock SupplierPayoutAccountRepository payoutAccounts;
    @Mock CommissionRateRepository rates;
    @Mock LedgerEntryRepository ledgerRepo;
    @Mock OrderClient orderClient;
    @Mock com.waylo.paymentservice.repository.ShareItemAllocationRepository allocations;

    final List<PaymentIntent> intentStore = new ArrayList<>();
    final List<EscrowItem> escrowStore = new ArrayList<>();
    final List<LedgerEntry> ledgerStore = new ArrayList<>();

    PaymentProvider provider = spy(new TestPaymentProvider());
    PaymentIntentService intentService;
    EscrowService escrowService;
    LedgerService ledger;

    final UUID customer = UUID.randomUUID();
    final UUID orderId = UUID.randomUUID();
    final UUID itemId = UUID.randomUUID();
    final UUID item2Id = UUID.randomUUID();
    final UUID seller = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        lenient().when(intents.findByOrderId(any())).thenAnswer(i -> intentStore.stream().filter(p -> p.getOrderId().equals(i.getArgument(0))).findFirst());
        lenient().when(intents.findByIdForUpdate(any())).thenAnswer(i -> intentStore.stream().filter(p -> p.getId().equals(i.getArgument(0))).findFirst());
        lenient().when(intents.saveAndFlush(any())).thenAnswer(i -> {
            PaymentIntent p = i.getArgument(0);
            if (!intentStore.contains(p)) intentStore.add(p);
            return p;
        });
        lenient().when(escrows.save(any())).thenAnswer(i -> { escrowStore.add(i.getArgument(0)); return i.getArgument(0); });
        lenient().when(escrows.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));
        lenient().when(escrows.findByOrderItemIdForUpdate(any())).thenAnswer(i -> escrowStore.stream().filter(e -> e.getOrderItemId().equals(i.getArgument(0))).findFirst());
        lenient().when(escrows.findByOrderItemId(any())).thenAnswer(i -> escrowStore.stream().filter(e -> e.getOrderItemId().equals(i.getArgument(0))).findFirst());
        lenient().when(escrows.findByPaymentIntentId(any())).thenAnswer(i -> escrowStore.stream().filter(e -> e.getPaymentIntentId().equals(i.getArgument(0))).toList());
        lenient().when(ledgerRepo.save(any())).thenAnswer(i -> { ledgerStore.add(i.getArgument(0)); return i.getArgument(0); });
        lenient().when(ledgerRepo.findByOrderIdOrderByOccurredAtAscEntryIdAsc(any())).thenAnswer(i -> ledgerStore.stream()
                .filter(e -> e.getOrderId().equals(i.getArgument(0))).toList());
        lenient().when(payoutAccounts.findByOrganizationId(any())).thenReturn(Optional.empty());
        // no FLIGHT commission rate at all: a DUFFEL item must not need one
        lenient().when(rates.findFirstByVerticalAndSupplierOrganizationIdAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(any(), any(), any()))
                .thenReturn(Optional.empty());
        lenient().when(rates.findFirstByVerticalAndSupplierOrganizationIdIsNullAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(any(), any()))
                .thenReturn(Optional.empty());
        ledger = new LedgerService(ledgerRepo);
        intentService = new PaymentIntentService(intents, escrows, payoutAccounts, new CommissionService(rates), ledger, orderClient,
                provider, allocations, NoWithholding.service());
        escrowService = new EscrowService(escrows, intents, payoutAccounts, ledger, provider, allocations);
    }

    OrderClient.OrderItemDto duffelItem(UUID id, String amount) {
        return new OrderClient.OrderItemDto(id, "FLIGHT", seller, new BigDecimal(amount), "TRY", new BigDecimal(amount),
                BigDecimal.ZERO, null, new BigDecimal("150.00"), null, null, "DUFFEL");
    }

    IntentResponse pay(OrderClient.OrderDto order, OrderClient.OrderDto paid) {
        when(orderClient.getOrder(orderId)).thenReturn(new OrderClient.Envelope<>(true, order, null));
        when(orderClient.markPaid(orderId)).thenReturn(new OrderClient.Envelope<>(true, paid, null));
        IntentResponse intent = intentService.createIntent(customer, "CUSTOMER", orderId);
        return intentService.confirm(customer, "CUSTOMER", intent.id(), "TEST_OK");
    }

    BigDecimal balance(LedgerAccount account) {
        return ledgerStore.stream().filter(e -> e.getAccount() == account)
                .map(e -> e.getCreditAmount().subtract(e.getDebitAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    @Test
    void ticketedDuffelItemSettlesInOneStepWithoutCommission() {
        OrderClient.OrderDto order = new OrderClient.OrderDto(orderId, customer, "PENDING", "TRY", new BigDecimal("5377.20"),
                List.of(duffelItem(itemId, "5227.20")));
        pay(order, order);
        EscrowItem e = escrowStore.get(0);
        assertThat(e.getStatus()).isEqualTo(EscrowStatus.RELEASED);
        assertThat(e.getSettlementReason()).isEqualTo("TICKETING");
        assertThat(balance(LedgerAccount.SUPPLIER_SETTLEMENT)).isEqualByComparingTo("5227.20");
        assertThat(balance(LedgerAccount.PLATFORM_COMMISSION)).isEqualByComparingTo("0");
        assertThat(balance(LedgerAccount.SUPPLIER_PAYABLE)).isEqualByComparingTo("0");
    }

    @Test
    void refundAfterAirlineQuoteComesFromSettlementOnce() {
        OrderClient.OrderDto order = new OrderClient.OrderDto(orderId, customer, "PENDING", "TRY", new BigDecimal("5377.20"),
                List.of(duffelItem(itemId, "5227.20")));
        pay(order, order);
        assertThat(escrowService.refundSettled(itemId, new BigDecimal("3951.02"))).isEqualByComparingTo("3951.02");
        assertThat(balance(LedgerAccount.SUPPLIER_SETTLEMENT)).isEqualByComparingTo("1276.18");
        // idempotent: the second call refunds nothing
        assertThat(escrowService.refundSettled(itemId, new BigDecimal("3951.02"))).isEqualByComparingTo("0");
        assertThat(balance(LedgerAccount.SUPPLIER_SETTLEMENT)).isEqualByComparingTo("1276.18");
    }

    @Test
    void refundNeverExceedsTheChargedAmount() {
        OrderClient.OrderDto order = new OrderClient.OrderDto(orderId, customer, "PENDING", "TRY", new BigDecimal("1150.00"),
                List.of(duffelItem(itemId, "1000.00")));
        pay(order, order);
        assertThat(escrowService.refundSettled(itemId, new BigDecimal("9999.00"))).isEqualByComparingTo("1000.00");
    }

    @Test
    void failedTicketInPackageRefundsFareAndServiceFee() {
        OrderClient.OrderDto order = new OrderClient.OrderDto(orderId, customer, "PENDING", "TRY", new BigDecimal("2300.00"),
                List.of(duffelItem(itemId, "1000.00"), duffelItem(item2Id, "1000.00")));
        OrderClient.OrderDto paid = new OrderClient.OrderDto(orderId, customer, "CONFIRMED", "TRY", new BigDecimal("2300.00"),
                order.items(), List.of(item2Id));
        pay(order, paid);
        EscrowItem failed = escrowStore.stream().filter(e -> e.getOrderItemId().equals(item2Id)).findFirst().orElseThrow();
        assertThat(failed.getStatus()).isEqualTo(EscrowStatus.REFUNDED);
        assertThat(ledger.serviceFeeRefunded(orderId, item2Id)).isTrue();
        assertThat(ledger.serviceFeeRefunded(orderId, itemId)).isFalse();
        EscrowItem ok = escrowStore.stream().filter(e -> e.getOrderItemId().equals(itemId)).findFirst().orElseThrow();
        assertThat(ok.getStatus()).isEqualTo(EscrowStatus.RELEASED);
    }

    @Test
    void pendingTicketKeepsEscrowHeldUntilSettleTicketed() {
        OrderClient.OrderItemDto pending = new OrderClient.OrderItemDto(itemId, "FLIGHT", seller, new BigDecimal("1000.00"), "TRY",
                new BigDecimal("1000.00"), BigDecimal.ZERO, null, new BigDecimal("150.00"), null, null, "DUFFEL", true);
        OrderClient.OrderDto order = new OrderClient.OrderDto(orderId, customer, "PENDING", "TRY", new BigDecimal("1150.00"),
                List.of(pending));
        pay(order, order);
        assertThat(escrowStore.get(0).getStatus()).isEqualTo(EscrowStatus.HELD);
        assertThat(balance(LedgerAccount.SUPPLIER_SETTLEMENT)).isEqualByComparingTo("0");
        escrowService.settleTicketed(itemId);
        escrowService.settleTicketed(itemId); // idempotent
        assertThat(escrowStore.get(0).getStatus()).isEqualTo(EscrowStatus.RELEASED);
        assertThat(balance(LedgerAccount.SUPPLIER_SETTLEMENT)).isEqualByComparingTo("1000.00");
    }

    // ---------- SEAT-MAP-CONTRACT.md 6.3: refused Duffel seat refunded at settlement ----------

    OrderClient.OrderItemDto seatItem(Boolean pending) {
        return new OrderClient.OrderItemDto(itemId, "FLIGHT", seller, new BigDecimal("6000.00"), "TRY",
                new BigDecimal("6503.37"), new BigDecimal("503.37"), "PLATFORM", new BigDecimal("150.00"), null, null,
                "DUFFEL", pending, null, Boolean.TRUE.equals(pending) ? null : new BigDecimal("1276.17"));
    }

    void assertBalanced() {
        BigDecimal debit = ledgerStore.stream().map(LedgerEntry::getDebitAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal credit = ledgerStore.stream().map(LedgerEntry::getCreditAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(debit).isEqualByComparingTo(credit);
    }

    @Test
    void refusedSeatShareIsRefundedAtSettlementAndCapsTheLaterRefund() {
        OrderClient.OrderDto order = new OrderClient.OrderDto(orderId, customer, "PENDING", "TRY", new BigDecimal("6150.00"),
                List.of(seatItem(null)));
        pay(order, order);
        EscrowItem e = escrowStore.get(0);
        assertThat(e.getStatus()).isEqualTo(EscrowStatus.RELEASED);
        // 1276.17 x 6000.00 / 6503.37 = 1177.39 (DOWN)
        assertThat(e.getSeatRefundAmount()).isEqualByComparingTo("1177.39");
        assertThat(balance(LedgerAccount.CUSTOMER_REFUND)).isEqualByComparingTo("1177.39");
        assertThat(balance(LedgerAccount.SUPPLIER_SETTLEMENT)).isEqualByComparingTo("4822.61");
        assertBalanced();
        verify(provider).refundItem(argThat(r -> r.amount().compareTo(new BigDecimal("1177.39")) == 0));
        verify(provider).releaseItem(argThat(r -> r.commissionAmount().compareTo(new BigDecimal("4822.61")) == 0));
        // a later airline cancellation refunds at most what is left
        assertThat(escrowService.refundSettled(itemId, new BigDecimal("9999.00"))).isEqualByComparingTo("4822.61");
        assertBalanced();
    }

    @Test
    void lateSettleWithSeatRefundIsIdempotent() {
        OrderClient.OrderDto order = new OrderClient.OrderDto(orderId, customer, "PENDING", "TRY", new BigDecimal("6150.00"),
                List.of(seatItem(true)));
        pay(order, order);
        assertThat(escrowStore.get(0).getStatus()).isEqualTo(EscrowStatus.HELD);
        escrowService.settleTicketed(itemId, new BigDecimal("1276.17"));
        escrowService.settleTicketed(itemId, new BigDecimal("1276.17")); // idempotent
        assertThat(escrowStore.get(0).getStatus()).isEqualTo(EscrowStatus.RELEASED);
        assertThat(balance(LedgerAccount.CUSTOMER_REFUND)).isEqualByComparingTo("1177.39");
        assertThat(balance(LedgerAccount.SUPPLIER_SETTLEMENT)).isEqualByComparingTo("4822.61");
        verify(provider, times(1)).refundItem(any());
        assertBalanced();
    }

    @Test
    void seatRefundWithoutDiscountIsTheSeatPrice() {
        EscrowItem e = new EscrowItem();
        e.setChargedAmount(new BigDecimal("6503.37"));
        e.setGrossAmount(new BigDecimal("6503.37"));
        assertThat(EscrowService.seatRefund(e, new BigDecimal("1276.17"))).isEqualByComparingTo("1276.17");
        assertThat(EscrowService.seatRefund(e, null)).isEqualByComparingTo("0");
    }

    @Test
    void heldInternalItemCannotUseSettledRefund() {
        OrderClient.OrderItemDto internal = new OrderClient.OrderItemDto(itemId, "HOTEL", seller, new BigDecimal("100.00"), "TRY");
        lenient().when(rates.findFirstByVerticalAndSupplierOrganizationIdIsNullAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(any(), any()))
                .thenAnswer(i -> {
                    com.waylo.paymentservice.domain.CommissionRate c = new com.waylo.paymentservice.domain.CommissionRate();
                    c.setRate(new BigDecimal("0.1000"));
                    return Optional.of(c);
                });
        OrderClient.OrderDto order = new OrderClient.OrderDto(orderId, customer, "PENDING", "TRY", new BigDecimal("100.00"), List.of(internal));
        pay(order, order);
        assertThatThrownBy(() -> escrowService.refundSettled(itemId, BigDecimal.TEN))
                .isInstanceOfSatisfying(BusinessRuleException.class, ex -> assertThat(ex.getRuleCode()).isEqualTo("ESCROW_NOT_SETTLED"));
    }
}
