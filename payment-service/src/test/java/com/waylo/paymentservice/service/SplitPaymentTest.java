package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.domain.CommissionRate;
import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.domain.LedgerAccount;
import com.waylo.paymentservice.domain.LedgerEntry;
import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
import com.waylo.paymentservice.domain.ShareItemAllocation;
import com.waylo.paymentservice.dto.CancellationDtos.PolicyRequest;
import com.waylo.paymentservice.dto.IntentResponse;
import com.waylo.paymentservice.dto.ShareIntentDtos.ShareIntentRequest;
import com.waylo.paymentservice.dto.ShareIntentDtos.ShareIntentResponse;
import com.waylo.paymentservice.exception.AccessDeniedException;
import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.exception.ConflictException;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.provider.TestPaymentProvider;
import com.waylo.paymentservice.repository.CommissionRateRepository;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import com.waylo.paymentservice.repository.LedgerEntryRepository;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import com.waylo.paymentservice.repository.ShareItemAllocationRepository;
import com.waylo.paymentservice.repository.SupplierPayoutAccountRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** Split bill payments (SPLIT-BILL-CONTRACT.md section 3) with in-memory repositories, TEST provider, mocked order client. */
@ExtendWith(MockitoExtension.class)
class SplitPaymentTest {

    @Mock PaymentIntentRepository intents;
    @Mock EscrowItemRepository escrows;
    @Mock SupplierPayoutAccountRepository payoutAccounts;
    @Mock CommissionRateRepository rates;
    @Mock LedgerEntryRepository ledgerRepo;
    @Mock OrderClient orderClient;
    @Mock ShareItemAllocationRepository allocations;

    final List<PaymentIntent> intentStore = new ArrayList<>();
    final List<EscrowItem> escrowStore = new ArrayList<>();
    final List<LedgerEntry> ledgerStore = new ArrayList<>();
    final List<ShareItemAllocation> allocationStore = new ArrayList<>();

    PaymentProvider provider = spy(new TestPaymentProvider());
    PaymentIntentService intentService;
    EscrowService escrowService;

    final UUID owner = UUID.randomUUID();
    final UUID friend = UUID.randomUUID();
    final UUID friend2 = UUID.randomUUID();
    final UUID orderId = UUID.randomUUID();
    final UUID itemId = UUID.randomUUID();
    final UUID item2Id = UUID.randomUUID();
    final UUID supplier = UUID.randomUUID();
    final UUID shareOwner = UUID.randomUUID();
    final UUID shareFriend = UUID.randomUUID();
    final UUID shareFriend2 = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        lenient().when(intents.findByOrderId(any())).thenAnswer(i -> intentStore.stream()
                .filter(p -> p.getOrderId().equals(i.getArgument(0)) && p.getShareId() == null).findFirst());
        lenient().when(intents.findByOrderIdAndShareIdIsNotNull(any())).thenAnswer(i -> intentStore.stream()
                .filter(p -> p.getOrderId().equals(i.getArgument(0)) && p.getShareId() != null).toList());
        lenient().when(intents.findByShareId(any())).thenAnswer(i -> intentStore.stream()
                .filter(p -> i.getArgument(0).equals(p.getShareId())).toList());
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
        lenient().when(escrows.findByOrderId(any())).thenAnswer(i -> escrowStore.stream().filter(e -> e.getOrderId().equals(i.getArgument(0))).toList());
        lenient().when(ledgerRepo.save(any())).thenAnswer(i -> { ledgerStore.add(i.getArgument(0)); return i.getArgument(0); });
        lenient().when(ledgerRepo.findByOrderIdOrderByOccurredAtAscEntryIdAsc(any())).thenAnswer(i -> ledgerStore.stream()
                .filter(e -> e.getOrderId().equals(i.getArgument(0))).toList());
        lenient().when(payoutAccounts.findByOrganizationId(any())).thenReturn(Optional.empty());
        lenient().when(allocations.save(any())).thenAnswer(i -> {
            ShareItemAllocation a = i.getArgument(0);
            if (!allocationStore.contains(a)) allocationStore.add(a);
            return a;
        });
        lenient().when(allocations.findByPaymentIntentId(any())).thenAnswer(i -> allocationStore.stream()
                .filter(a -> a.getPaymentIntentId().equals(i.getArgument(0))).toList());
        lenient().when(allocations.findByOrderIdAndOrderItemId(any(), any())).thenAnswer(i -> allocationStore.stream()
                .filter(a -> a.getOrderId().equals(i.getArgument(0)) && a.getOrderItemId().equals(i.getArgument(1))).toList());
        lenient().when(rates.findFirstByVerticalAndSupplierOrganizationIdAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(any(), any(), any()))
                .thenReturn(Optional.empty());
        lenient().when(rates.findFirstByVerticalAndSupplierOrganizationIdIsNullAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(any(), any()))
                .thenAnswer(i -> Optional.of(rate("0.1000")));
        LedgerService ledger = new LedgerService(ledgerRepo);
        intentService = new PaymentIntentService(intents, escrows, payoutAccounts, new CommissionService(rates), ledger, orderClient, provider,
                allocations, NoWithholding.service());
        escrowService = new EscrowService(escrows, intents, payoutAccounts, ledger, provider, allocations);
    }

    static CommissionRate rate(String r) {
        CommissionRate c = new CommissionRate();
        c.setRate(new BigDecimal(r));
        return c;
    }

    OrderClient.OrderDto order(String status, String... amounts) {
        List<OrderClient.OrderItemDto> items = new ArrayList<>();
        BigDecimal total = BigDecimal.ZERO;
        UUID[] ids = {itemId, item2Id};
        for (int i = 0; i < amounts.length; i++) {
            items.add(new OrderClient.OrderItemDto(ids[i], "HOTEL", supplier, new BigDecimal(amounts[i]), "TRY"));
            total = total.add(new BigDecimal(amounts[i]));
        }
        return new OrderClient.OrderDto(orderId, owner, status, "TRY", total, items);
    }

    void givenOrder(OrderClient.OrderDto o) {
        lenient().when(orderClient.getOrder(orderId)).thenReturn(new OrderClient.Envelope<>(true, o, null));
        lenient().when(orderClient.markSharePaid(eq(orderId), any(), any())).thenReturn(new OrderClient.Envelope<>(true, null, null));
    }

    ShareIntentResponse shareIntent(UUID shareId, UUID payer, String amount) {
        return intentService.createShareIntent(orderId, new ShareIntentRequest(shareId, payer, new BigDecimal(amount), "TRY", null));
    }

    /** Share intent with the 7.1 offset, as package-booking sends it today. */
    ShareIntentResponse shareIntentAt(UUID shareId, UUID payer, String amount, String offset) {
        return intentService.createShareIntent(orderId,
                new ShareIntentRequest(shareId, payer, new BigDecimal(amount), "TRY", new BigDecimal(offset)));
    }

    IntentResponse pay(ShareIntentResponse s) {
        return intentService.confirm(s.payerId(), "CUSTOMER", s.intentId(), "TEST_OK");
    }

    /** 100.00 split in three: 33.34 (owner, remainder) + 33.33 + 33.33, every share paid. */
    void fullyPaidThreeWay(String... itemAmounts) {
        givenOrder(order("PENDING", itemAmounts));
        pay(shareIntent(shareOwner, owner, "33.34"));
        pay(shareIntent(shareFriend, friend, "33.33"));
        pay(shareIntent(shareFriend2, friend2, "33.33"));
    }

    void assertLedgerBalanced() {
        ledgerStore.stream().collect(Collectors.groupingBy(LedgerEntry::getGroupId)).values().forEach(group -> {
            BigDecimal g = group.stream().map(e -> e.getDebitAmount().subtract(e.getCreditAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
            assertThat(g).isEqualByComparingTo("0");
        });
    }

    /** CUSTOMER_REFUND credits per correlation (intent id). */
    Map<UUID, BigDecimal> refundsByIntent() {
        return ledgerStore.stream().filter(e -> e.getAccount() == LedgerAccount.CUSTOMER_REFUND)
                .collect(Collectors.groupingBy(LedgerEntry::getCorrelationId,
                        Collectors.reducing(BigDecimal.ZERO, LedgerEntry::getCreditAmount, BigDecimal::add)));
    }

    UUID intentOf(UUID payer) {
        return intentStore.stream().filter(p -> p.getCustomerId().equals(payer) && p.getShareId() != null).findFirst().orElseThrow().getId();
    }

    // ---- intent binding and payer check ----

    @Test
    void shareIntent_isBoundToOrderShareAndPayer_andIdempotent() {
        givenOrder(order("PENDING", "100.00"));
        ShareIntentResponse first = shareIntent(shareFriend, friend, "33.33");
        assertThat(first.orderId()).isEqualTo(orderId);
        assertThat(first.shareId()).isEqualTo(shareFriend);
        assertThat(first.payerId()).isEqualTo(friend);
        assertThat(first.amount()).isEqualByComparingTo("33.33");
        assertThat(first.status()).isEqualTo(PaymentIntentStatus.REQUIRES_PAYMENT);
        assertThat(first.testMode()).isTrue();
        ShareIntentResponse again = shareIntent(shareFriend, friend, "33.33");
        assertThat(again.intentId()).isEqualTo(first.intentId());
        assertThat(intentStore).hasSize(1);
        assertThat(intentStore.get(0).getIdempotencyKey()).isEqualTo("share-intent-" + shareFriend + "-" + friend);
    }

    @Test
    void shareIntent_differentAmountOrOtherOrder_isConflict() {
        givenOrder(order("PENDING", "100.00"));
        shareIntent(shareFriend, friend, "33.33");
        assertThatThrownBy(() -> shareIntent(shareFriend, friend, "50.00"))
                .isInstanceOfSatisfying(ConflictException.class, e -> assertThat(e.getCode()).isEqualTo("SHARE_INTENT_CONFLICT"));
        assertThatThrownBy(() -> intentService.createShareIntent(UUID.randomUUID(),
                new ShareIntentRequest(shareFriend, friend, new BigDecimal("33.33"), "TRY", null)))
                .isInstanceOfSatisfying(ConflictException.class, e -> assertThat(e.getCode()).isEqualTo("SHARE_INTENT_CONFLICT"));
    }

    @Test
    void shareIntent_orderNotPending_orAmountAboveTotal_is422() {
        givenOrder(order("CONFIRMED", "100.00"));
        assertThatThrownBy(() -> shareIntent(shareFriend, friend, "33.33"))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("ORDER_NOT_PAYABLE"));
        givenOrder(order("PENDING", "100.00"));
        assertThatThrownBy(() -> shareIntent(shareFriend, friend, "100.01"))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("SHARE_AMOUNT_INVALID"));
        assertThat(intentStore).isEmpty();
    }

    @Test
    void confirm_onlyByThePayer() {
        givenOrder(order("PENDING", "100.00"));
        ShareIntentResponse s = shareIntent(shareFriend, friend, "33.33");
        assertThatThrownBy(() -> intentService.confirm(owner, "CUSTOMER", s.intentId(), "TEST_OK")).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> intentService.confirm(friend, "ADMIN", s.intentId(), "TEST_OK")).isInstanceOf(AccessDeniedException.class);
        verify(provider, never()).authorize(any());
        assertThat(pay(s).status()).isEqualTo(PaymentIntentStatus.AUTHORIZED);
    }

    @Test
    void newPayer_supersedesUnpaidIntent_butNotAPaidShare() {
        givenOrder(order("PENDING", "100.00"));
        ShareIntentResponse self = shareIntent(shareFriend, friend, "33.33");
        ShareIntentResponse byOwner = shareIntent(shareFriend, owner, "33.33"); // owner pays the friend's share (consent checked upstream)
        assertThat(intentStore.stream().filter(p -> p.getId().equals(self.intentId())).findFirst().orElseThrow().getStatus())
                .isEqualTo(PaymentIntentStatus.CANCELLED);
        pay(byOwner);
        assertThatThrownBy(() -> shareIntent(shareFriend, friend, "33.33"))
                .isInstanceOfSatisfying(ConflictException.class, e -> assertThat(e.getCode()).isEqualTo("SHARE_ALREADY_PAID"));
        assertThatThrownBy(() -> intentService.confirm(friend, "CUSTOMER", self.intentId(), "TEST_OK"))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("INTENT_CANCELLED"));
    }

    @Test
    void singleIntentRefused_onceOrderIsSplit() {
        givenOrder(order("PENDING", "100.00"));
        shareIntent(shareFriend, friend, "33.33");
        assertThatThrownBy(() -> intentService.createIntent(owner, "CUSTOMER", orderId))
                .isInstanceOfSatisfying(ConflictException.class, e -> assertThat(e.getCode()).isEqualTo("ORDER_IS_SPLIT"));
    }

    OrderClient.OrderDto splitOrder(String status, String amount) {
        OrderClient.OrderDto o = order(status, amount);
        return new OrderClient.OrderDto(o.id(), o.customerId(), o.status(), o.currency(), o.totalAmount(), o.items(), List.of(), true);
    }

    @Test
    void singleIntentRefused_whenOrderViewIsSplit_beforeAnyShareIntent() {
        givenOrder(splitOrder("PENDING", "100.00"));
        assertThatThrownBy(() -> intentService.createIntent(owner, "CUSTOMER", orderId))
                .isInstanceOfSatisfying(ConflictException.class, e -> assertThat(e.getCode()).isEqualTo("ORDER_IS_SPLIT"));
        assertThat(intentStore).isEmpty();
    }

    @Test
    void singleIntentConfirmRefused_andCancelled_whenOrderBecameSplit() {
        givenOrder(order("PENDING", "100.00"));
        IntentResponse whole = intentService.createIntent(owner, "CUSTOMER", orderId);
        givenOrder(splitOrder("PENDING", "100.00"));
        assertThatThrownBy(() -> intentService.confirm(owner, "CUSTOMER", whole.id(), "TEST_OK"))
                .isInstanceOfSatisfying(ConflictException.class, e -> assertThat(e.getCode()).isEqualTo("ORDER_IS_SPLIT"));
        assertThat(intentStore).singleElement().satisfies(p -> {
            assertThat(p.getStatus()).isEqualTo(PaymentIntentStatus.CANCELLED);
            assertThat(p.getProviderPaymentId()).isNull();
        });
        verify(provider, never()).authorize(any());
        verify(orderClient, never()).markPaid(any());
        assertThat(escrowStore).isEmpty();
        assertThat(ledgerStore).isEmpty();
        assertThatThrownBy(() -> intentService.confirm(owner, "CUSTOMER", whole.id(), "TEST_OK"))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("INTENT_CANCELLED"));
    }

    @Test
    void singlePayer_notSplit_isUnchanged() {
        givenOrder(order("PENDING", "100.00"));
        when(orderClient.markPaid(orderId)).thenReturn(new OrderClient.Envelope<>(true, null, null));
        IntentResponse whole = intentService.createIntent(owner, "CUSTOMER", orderId);
        assertThat(whole.amount()).isEqualByComparingTo("100.00");
        intentService.confirm(owner, "CUSTOMER", whole.id(), "TEST_OK");
        assertThat(intentStore).singleElement().satisfies(p -> assertThat(p.getStatus()).isEqualTo(PaymentIntentStatus.AUTHORIZED));
        verify(orderClient).markPaid(orderId);
        assertThat(escrowStore).hasSize(1);
        assertLedgerBalanced();
    }

    // ---- capture -> split paid call ----

    @Test
    void capture_callsSplitPaid_notWholeOrderPaid_andHoldsNoEscrowYet() {
        givenOrder(order("PENDING", "100.00"));
        ShareIntentResponse s = shareIntent(shareFriend, friend, "33.33");
        IntentResponse r = pay(s);
        assertThat(r.status()).isEqualTo(PaymentIntentStatus.AUTHORIZED);
        ArgumentCaptor<OrderClient.SharePaidRequest> body = ArgumentCaptor.forClass(OrderClient.SharePaidRequest.class);
        verify(orderClient).markSharePaid(eq(orderId), eq(shareFriend), body.capture());
        assertThat(body.getValue().intentId()).isEqualTo(s.intentId());
        assertThat(body.getValue().payerId()).isEqualTo(friend);
        verify(orderClient, never()).markPaid(any());
        assertThat(escrowStore).isEmpty();
        assertThat(ledgerStore).allSatisfy(l -> assertThat(l.getAccount()).isIn(LedgerAccount.CUSTOMER_PAYMENT, LedgerAccount.SPLIT_SHARE_PENDING)); // D145 follow-up: only the pending share
        ArgumentCaptor<PaymentProvider.AuthorizeRequest> auth = ArgumentCaptor.forClass(PaymentProvider.AuthorizeRequest.class);
        verify(provider).authorize(auth.capture());
        assertThat(auth.getValue().amount()).isEqualByComparingTo("33.33");
        assertThat(auth.getValue().customerId()).isEqualTo(friend);
    }

    @Test
    void capture_isIdempotent() {
        givenOrder(order("PENDING", "100.00"));
        ShareIntentResponse s = shareIntent(shareFriend, friend, "33.33");
        pay(s);
        assertThat(pay(s).status()).isEqualTo(PaymentIntentStatus.AUTHORIZED);
        verify(provider, times(1)).authorize(any());
        verify(orderClient, times(1)).markSharePaid(any(), any(), any());
        assertThat(shareIntent(shareFriend, friend, "33.33").intentId()).isEqualTo(s.intentId());
    }

    @Test
    void capture_declined_failsIntent_noPaidCall() {
        givenOrder(order("PENDING", "100.00"));
        ShareIntentResponse s = shareIntent(shareFriend, friend, "33.33");
        IntentResponse r = intentService.confirm(friend, "CUSTOMER", s.intentId(), "TEST_DECLINE");
        assertThat(r.status()).isEqualTo(PaymentIntentStatus.FAILED);
        verify(orderClient, never()).markSharePaid(any(), any(), any());
    }

    @Test
    void capture_splitPaidCallFails_cancelsProviderPayment_andPropagates() {
        givenOrder(order("PENDING", "100.00"));
        when(orderClient.markSharePaid(eq(orderId), any(), any())).thenThrow(new BusinessRuleException("SPLIT_EXPIRED", "expired"));
        ShareIntentResponse s = shareIntent(shareFriend, friend, "33.33");
        assertThatThrownBy(() -> pay(s)).isInstanceOf(BusinessRuleException.class);
        verify(provider).cancel(any());
    }

    // ---- escrow funding once every share is captured ----

    @Test
    void lastShare_fundsEscrowOnce_withLedgerCapturePerIntent() {
        fullyPaidThreeWay("100.00");
        assertThat(escrowStore).hasSize(1);
        EscrowItem e = escrowStore.get(0);
        assertThat(e.getChargedAmount()).isEqualByComparingTo("100.00");
        assertThat(e.getCommissionAmount()).isEqualByComparingTo("10.00");
        assertThat(e.getPaymentIntentId()).isEqualTo(intentOf(owner)); // anchor: the largest share
        Map<UUID, BigDecimal> captures = ledgerStore.stream().filter(l -> l.getAccount() == LedgerAccount.CUSTOMER_FUNDS_HELD)
                .collect(Collectors.groupingBy(LedgerEntry::getCorrelationId,
                        Collectors.reducing(BigDecimal.ZERO, LedgerEntry::getCreditAmount, BigDecimal::add)));
        assertThat(captures).hasSize(3);
        assertThat(captures.get(intentOf(owner))).isEqualByComparingTo("33.34");
        assertThat(captures.get(intentOf(friend))).isEqualByComparingTo("33.33");
        assertThat(captures.get(intentOf(friend2))).isEqualByComparingTo("33.33");
        assertLedgerBalanced();
        verify(orderClient, times(3)).markSharePaid(any(), any(), any());
        verify(orderClient, never()).markPaid(any());
    }

    // ---- refunds ----

    @Test
    void refundBeforeConfirmation_returnsEveryCapturedShareInFull_andIsIdempotent() {
        givenOrder(order("PENDING", "100.00"));
        pay(shareIntent(shareOwner, owner, "33.34"));
        pay(shareIntent(shareFriend, friend, "33.33"));
        shareIntent(shareFriend2, friend2, "33.33"); // never paid
        List<ShareIntentResponse> out = intentService.refundShareIntents(orderId);
        assertThat(out).hasSize(3);
        assertThat(intentStore).filteredOn(p -> !p.getCustomerId().equals(friend2))
                .allSatisfy(p -> assertThat(p.getStatus()).isEqualTo(PaymentIntentStatus.REFUNDED));
        assertThat(intentStore).filteredOn(p -> p.getCustomerId().equals(friend2))
                .allSatisfy(p -> assertThat(p.getStatus()).isEqualTo(PaymentIntentStatus.CANCELLED));
        verify(provider, times(2)).cancel(any());
        intentService.refundShareIntents(orderId);
        verify(provider, times(2)).cancel(any());
        // D145 follow-up: each captured share was booked as pending and went back from there, once; nothing else
        assertThat(pending()).isEqualByComparingTo("0");
        assertThat(refundsByIntent()).containsOnlyKeys(intentOf(owner), intentOf(friend));
        assertThat(refundsByIntent().get(intentOf(owner))).isEqualByComparingTo("33.34");
        assertThat(ledgerStore).allSatisfy(l -> assertThat(l.getAccount()).isIn(LedgerAccount.CUSTOMER_PAYMENT,
                LedgerAccount.SPLIT_SHARE_PENDING, LedgerAccount.CUSTOMER_REFUND));
        assertLedgerBalanced();
    }

    @Test
    void refundBeforeConfirmation_refusedOnceFunded() {
        fullyPaidThreeWay("100.00");
        assertThatThrownBy(() -> intentService.refundShareIntents(orderId))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("SPLIT_ALREADY_FUNDED"));
    }

    @Test
    void refundAfterConfirmation_isProRata_remainderToLargestShare_ledgerPerIntent() {
        fullyPaidThreeWay("60.00", "40.00");
        escrowService.refund(item2Id); // 40.00 back: 13.34 + 13.33 + 13.33
        Map<UUID, BigDecimal> refunds = refundsByIntent();
        assertThat(refunds).hasSize(3);
        assertThat(refunds.get(intentOf(owner))).isEqualByComparingTo("13.34");
        assertThat(refunds.get(intentOf(friend))).isEqualByComparingTo("13.33");
        assertThat(refunds.get(intentOf(friend2))).isEqualByComparingTo("13.33");
        verify(provider, times(3)).refundItem(any());
        assertThat(intentStore).allSatisfy(p -> assertThat(p.getStatus()).isEqualTo(PaymentIntentStatus.PARTIALLY_REFUNDED));
        escrowService.refund(item2Id); // idempotent
        verify(provider, times(3)).refundItem(any());
        assertLedgerBalanced();
    }

    @Test
    void cancelAfterConfirmation_fullRefund_sumsToChargedAmount() {
        fullyPaidThreeWay("100.00");
        escrowService.cancel(itemId, new PolicyRequest(com.waylo.paymentservice.domain.CancellationPolicy.FREE_CANCELLATION, null, null));
        Map<UUID, BigDecimal> refunds = refundsByIntent();
        assertThat(refunds.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("100.00");
        assertThat(refunds.get(intentOf(owner))).isEqualByComparingTo("33.34");
        assertThat(intentStore).allSatisfy(p -> assertThat(p.getStatus()).isEqualTo(PaymentIntentStatus.REFUNDED));
        assertLedgerBalanced();
    }

    // ---- pro-rata math ----

    @Test
    void proRata_roundsDown_remainderToLargest_sumsExactly() {
        assertThat(SplitShares.proRata(new BigDecimal("100.00"), List.of(new BigDecimal("33.33"), new BigDecimal("33.34"), new BigDecimal("33.33"))))
                .containsExactly(new BigDecimal("33.33"), new BigDecimal("33.34"), new BigDecimal("33.33"));
        List<BigDecimal> parts = SplitShares.proRata(new BigDecimal("10.00"),
                List.of(new BigDecimal("1.00"), new BigDecimal("1.00"), new BigDecimal("1.00")));
        assertThat(parts).containsExactly(new BigDecimal("3.34"), new BigDecimal("3.33"), new BigDecimal("3.33")); // tie: first
        List<BigDecimal> uneven = SplitShares.proRata(new BigDecimal("0.05"), List.of(new BigDecimal("50.00"), new BigDecimal("25.01")));
        assertThat(uneven.stream().reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("0.05");
        assertThat(uneven).containsExactly(new BigDecimal("0.04"), new BigDecimal("0.01"));
        assertThatThrownBy(() -> SplitShares.proRata(BigDecimal.ONE, List.of())).isInstanceOf(IllegalArgumentException.class);
    }

    // ---- section 7: one exact allocation per share payment ----

    /** 100.00 split in three with offsets: 33.34 @ 0.00 (owner) + 33.33 @ 33.34 + 33.33 @ 66.67, every share paid. */
    void fullyPaidThreeWayWithOffsets(String... itemAmounts) {
        givenOrder(order("PENDING", itemAmounts));
        pay(shareIntentAt(shareOwner, owner, "33.34", "0.00"));
        pay(shareIntentAt(shareFriend, friend, "33.33", "33.34"));
        pay(shareIntentAt(shareFriend2, friend2, "33.33", "66.67"));
    }

    /** The item values plan(order) computes for order("PENDING", "60.00", "40.00") at 10 %: supplier 54.00 / 36.00. */
    List<ShareAllocation.Item> items6040() {
        return List.of(new ShareAllocation.Item(itemId, new BigDecimal("60.00"), new BigDecimal("54.00"), BigDecimal.ZERO),
                new ShareAllocation.Item(item2Id, new BigDecimal("40.00"), new BigDecimal("36.00"), BigDecimal.ZERO));
    }

    PaymentIntent intentById(UUID id) {
        return intentStore.stream().filter(p -> p.getId().equals(id)).findFirst().orElseThrow();
    }

    List<ShareItemAllocation> rowsOf(UUID orderItemId) {
        return allocationStore.stream().filter(a -> a.getOrderItemId().equals(orderItemId)).toList();
    }

    @Test
    void confirmWithOffset_sendsTheExactAllocation_andStoresOneRowPerPartWithItsRef() {
        givenOrder(order("PENDING", "60.00", "40.00"));
        List<PaymentProvider.AuthorizeResult> results = new ArrayList<>();
        doAnswer(inv -> {
            PaymentProvider.AuthorizeResult r = (PaymentProvider.AuthorizeResult) inv.callRealMethod();
            results.add(r);
            return r;
        }).when(provider).authorize(any());
        ShareIntentResponse s = shareIntentAt(shareFriend, friend, "33.33", "33.34");
        assertThat(intentById(s.intentId()).getShareOffset()).isEqualByComparingTo("33.34");
        pay(s);

        List<ShareAllocation.Part> expected = ShareAllocation.allocate(new BigDecimal("33.34"), new BigDecimal("33.33"), items6040());
        assertThat(expected).hasSize(2); // 12.10: every share pays its proportion of every item
        ArgumentCaptor<PaymentProvider.AuthorizeRequest> auth = ArgumentCaptor.forClass(PaymentProvider.AuthorizeRequest.class);
        verify(provider).authorize(auth.capture());
        assertThat(auth.getValue().amount()).isEqualByComparingTo("33.33");
        assertThat(auth.getValue().items()).containsExactlyElementsOf(expected.stream().map(p -> new PaymentProvider.ItemAllocation(
                p.orderItemId(), "TEST-SUBMERCHANT-" + supplier, p.amount(), p.supplier())).toList());

        Map<UUID, String> refs = results.get(0).itemRefs();
        assertThat(allocationStore).hasSize(2).allSatisfy(row -> {
            ShareAllocation.Part p = expected.stream().filter(x -> x.orderItemId().equals(row.getOrderItemId())).findFirst().orElseThrow();
            assertThat(row.getPaymentIntentId()).isEqualTo(s.intentId());
            assertThat(row.getOrderId()).isEqualTo(orderId);
            assertThat(row.getAmount()).isEqualTo(p.amount());
            assertThat(row.getSupplierAmount()).isEqualTo(p.supplier());
            assertThat(row.getPlatformCost()).isEqualByComparingTo("0");
            assertThat(row.getProviderItemRef()).isNotNull().isEqualTo(refs.get(row.getOrderItemId()));
            assertThat(row.getStatus()).isEqualTo(EscrowStatus.HELD);
            assertThat(row.getCreatedAt()).isNotNull();
        });
    }

    /** collected = refunded + held + released, to the kuruş, per payer (ledger of the stored rows). */
    void assertMoneyRule() {
        for (PaymentIntent p : intentStore.stream().filter(SplitShares::captured).toList()) {
            BigDecimal rows = allocationStore.stream().filter(r -> r.getPaymentIntentId().equals(p.getId()))
                    .map(r -> r.getAmount().add(r.feePart())).reduce(BigDecimal.ZERO, BigDecimal::add);
            assertThat(rows).as("collected of %s", p.getCustomerId()).isEqualByComparingTo(p.getAmount());
        }
        BigDecimal collected = intentStore.stream().filter(SplitShares::captured).map(PaymentIntent::getAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal parts = BigDecimal.ZERO;
        for (EscrowStatus s : List.of(EscrowStatus.HELD, EscrowStatus.RELEASED, EscrowStatus.REFUNDED)) {
            parts = parts.add(allocationStore.stream().filter(r -> r.getStatus() == s)
                    .map(r -> r.getAmount().add(r.feePart())).reduce(BigDecimal.ZERO, BigDecimal::add));
        }
        assertThat(parts).isEqualByComparingTo(collected);
    }

    // ---- PERSONA-FIXES-CONTRACT.md 12.21: split orders with a service fee ----

    final UUID flightSupplier = UUID.randomUUID();

    OrderClient.OrderItemDto flight(UUID id, String amount, String fee, String supplierCode) {
        return new OrderClient.OrderItemDto(id, "FLIGHT", flightSupplier, new BigDecimal(amount), "TRY", new BigDecimal(amount),
                BigDecimal.ZERO, null, new BigDecimal(fee), null, null, supplierCode);
    }

    void givenItems(OrderClient.OrderItemDto... items) {
        BigDecimal total = java.util.Arrays.stream(items).map(i -> i.amount().add(i.effectiveServiceFee())).reduce(BigDecimal.ZERO, BigDecimal::add);
        givenOrder(new OrderClient.OrderDto(orderId, owner, "PENDING", "TRY", total, List.of(items)));
    }

    /** PLATFORM_SERVICE_FEE credits minus debits per correlation (intent id). */
    Map<UUID, BigDecimal> feeByIntent() {
        return ledgerStore.stream().filter(e -> e.getAccount() == LedgerAccount.PLATFORM_SERVICE_FEE)
                .collect(Collectors.groupingBy(LedgerEntry::getCorrelationId,
                        Collectors.reducing(BigDecimal.ZERO, e -> e.getCreditAmount().subtract(e.getDebitAmount()), BigDecimal::add)));
    }

    /** 10.2: the order's money breakdown balances (collected = refunded + held + released parts + fee). */
    void assertBreakdownBalanced() {
        var r = AdminOrderMoneyService.build(orderId, intentStore, escrowStore, ledgerStore);
        assertThat(r.difference()).as("breakdown difference").isEqualByComparingTo("0");
        assertThat(r.balanced()).isTrue();
    }

    ServiceFeeRefundService feeRefunds() {
        return new ServiceFeeRefundService(new LedgerService(ledgerRepo), intents, provider, escrows, allocations);
    }

    @Test
    void flightWithFee_twoPeople_bothPay_feeBookedPerPayer_airlineCancelGivesEachHisFeePart_12_21() {
        // live 31.12: flight 1.670,00 + fee 49,00, two shares of 859,50; the second payment answered 400 before
        givenItems(flight(itemId, "1670.00", "49.00", "INTERNAL"));
        pay(shareIntentAt(shareOwner, owner, "859.50", "0.00"));
        pay(shareIntentAt(shareFriend, friend, "859.50", "859.50"));
        assertThat(allocationStore).hasSize(2).allSatisfy(r -> {
            assertThat(r.getAmount()).isEqualByComparingTo("835.00");
            assertThat(r.getServiceFeeAmount()).isEqualByComparingTo("24.50");
        });
        assertThat(feeByIntent()).containsOnlyKeys(intentOf(owner), intentOf(friend));
        feeByIntent().values().forEach(v -> assertThat(v).isEqualByComparingTo("24.50"));
        assertMoneyRule();
        assertBreakdownBalanced();

        // the airline cancelled: the item and the fee go back, every payer from his own payment and item ref
        escrowService.refund(itemId);
        var fee = feeRefunds().refund(orderId, List.of(new ServiceFeeRefundService.ItemFee(itemId, new BigDecimal("49.00"))));
        assertThat(fee.refunded()).isEqualByComparingTo("49.00");
        Map<UUID, BigDecimal> refunds = refundsByIntent();
        assertThat(refunds.get(intentOf(owner))).isEqualByComparingTo("859.50");
        assertThat(refunds.get(intentOf(friend))).isEqualByComparingTo("859.50");
        ArgumentCaptor<PaymentProvider.RefundRequest> ref = ArgumentCaptor.forClass(PaymentProvider.RefundRequest.class);
        verify(provider, times(4)).refundItem(ref.capture());
        for (ShareItemAllocation row : allocationStore) {
            String payment = intentById(row.getPaymentIntentId()).getProviderPaymentId();
            assertThat(ref.getAllValues()).anySatisfy(q -> {
                assertThat(q.providerPaymentId()).isEqualTo(payment);
                assertThat(q.providerItemRef()).isEqualTo(row.getProviderItemRef());
                assertThat(q.amount()).isEqualByComparingTo("24.50");
            });
        }
        assertLedgerBalanced();
        assertBreakdownBalanced();
        feeRefunds().refund(orderId, List.of(new ServiceFeeRefundService.ItemFee(itemId, new BigDecimal("49.00")))); // idempotent
        verify(provider, times(4)).refundItem(any());
    }

    @Test
    void hotelAndFlightWithFee_threePeople_customerCancelKeepsTheFee_releaseBalances_12_21() {
        givenItems(new OrderClient.OrderItemDto(itemId, "HOTEL", supplier, new BigDecimal("1000.00"), "TRY"),
                flight(item2Id, "1670.00", "49.00", "INTERNAL"));
        pay(shareIntentAt(shareOwner, owner, "906.34", "0.00"));
        pay(shareIntentAt(shareFriend, friend, "906.33", "906.34"));
        pay(shareIntentAt(shareFriend2, friend2, "906.33", "1812.67"));
        assertThat(rowsOf(item2Id)).hasSize(3);
        assertThat(rowsOf(item2Id).stream().map(ShareItemAllocation::getServiceFeeAmount).reduce(BigDecimal.ZERO, BigDecimal::add))
                .isEqualByComparingTo("49.00");
        assertThat(rowsOf(itemId)).allSatisfy(r -> assertThat(r.getServiceFeeAmount()).isEqualByComparingTo("0"));
        assertThat(feeByIntent()).hasSize(3);
        assertMoneyRule();

        var cancelled = escrowService.cancel(itemId, new PolicyRequest(com.waylo.paymentservice.domain.CancellationPolicy.FREE_CANCELLATION, null, null));
        assertThat(cancelled.payerRefunds().stream().map(com.waylo.paymentservice.dto.CancellationDtos.PayerRefund::amount)
                .reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("1000.00"); // no fee promised
        assertThat(new LedgerService(ledgerRepo).serviceFeeBalance(orderId)).isEqualByComparingTo("49.00"); // fee kept
        escrowService.release(item2Id);
        verify(provider, times(3)).releaseItem(any());
        assertLedgerBalanced();
        assertMoneyRule();
        assertBreakdownBalanced();
    }

    @Test
    void hostedShareOfAFlightWithFee_basketAddsUpToThePayment_feeInTheFlightLine_12_21() {
        givenItems(new OrderClient.OrderItemDto(itemId, "HOTEL", supplier, new BigDecimal("1000.00"), "TRY"),
                flight(item2Id, "1670.00", "49.00", "INTERNAL"));
        for (String[] s : List.of(new String[]{"906.34", "0.00"}, new String[]{"906.33", "906.34"}, new String[]{"906.33", "1812.67"})) {
            UUID share = UUID.randomUUID();
            ShareIntentResponse r = shareIntentAt(share, friend, s[0], s[1]);
            var plan = intentService.prepareHosted(friend, "CUSTOMER", r.intentId());
            assertThat(plan.lines().stream().map(l -> l.part().add(l.feePart())).reduce(BigDecimal.ZERO, BigDecimal::add))
                    .isEqualByComparingTo(s[0]);
            assertThat(plan.lines()).filteredOn(l -> l.orderItemId().equals(itemId))
                    .allSatisfy(l -> assertThat(l.feePart()).isEqualByComparingTo("0"));
            assertThat(plan.lines()).filteredOn(l -> l.orderItemId().equals(item2Id)).singleElement()
                    .satisfies(l -> assertThat(l.feePart().signum()).isPositive());
        }
    }

    @Test
    void rowsStoredWithoutFeePart_keepTodaysFeeRefund() {
        givenItems(flight(itemId, "1670.00", "49.00", "INTERNAL"));
        pay(shareIntentAt(shareOwner, owner, "859.50", "0.00"));
        pay(shareIntentAt(shareFriend, friend, "859.50", "859.50"));
        allocationStore.forEach(r -> r.setServiceFeeAmount(null)); // as stored before V23
        feeRefunds().refund(orderId, List.of(new ServiceFeeRefundService.ItemFee(itemId, new BigDecimal("49.00"))));
        verify(provider, times(1)).refundItem(any()); // one refund on one intent, as before
        assertLedgerBalanced();
    }

    @Test
    void duffelFlightInASplitOrder_isSettledPerPayer_12_21() {
        givenItems(flight(itemId, "1670.00", "49.00", "DUFFEL"));
        pay(shareIntentAt(shareOwner, owner, "859.50", "0.00"));
        pay(shareIntentAt(shareFriend, friend, "859.50", "859.50"));
        escrowService.settleTicketed(itemId);
        ArgumentCaptor<PaymentProvider.ReleaseRequest> rel = ArgumentCaptor.forClass(PaymentProvider.ReleaseRequest.class);
        verify(provider, times(2)).releaseItem(rel.capture());
        assertThat(rel.getAllValues()).extracting(PaymentProvider.ReleaseRequest::providerPaymentId)
                .containsExactlyInAnyOrder(intentById(intentOf(owner)).getProviderPaymentId(), intentById(intentOf(friend)).getProviderPaymentId());
        assertThat(rowsOf(itemId)).allSatisfy(r -> assertThat(r.getStatus()).isEqualTo(EscrowStatus.RELEASED));
        assertThat(escrowStore.get(0).getSettlementReason()).isEqualTo("TICKETING");
        assertLedgerBalanced();
        assertMoneyRule();
        assertBreakdownBalanced();
    }

    @Test
    void lateBusTicketOfASplitOrder_previewSaysMoneyBack_12_22() {
        givenItems(new OrderClient.OrderItemDto(itemId, "BUS", supplier, new BigDecimal("400.00"), "TRY"),
                new OrderClient.OrderItemDto(item2Id, "BUS", supplier, new BigDecimal("400.00"), "TRY"));
        pay(shareIntentAt(shareOwner, owner, "400.00", "0.00"));
        pay(shareIntentAt(shareFriend, friend, "400.00", "400.00"));
        // 2 h before departure, the 12 h free window is over: a single payer would get an open ticket
        PolicyRequest late = new PolicyRequest(com.waylo.paymentservice.domain.CancellationPolicy.FREE_UNTIL, 12,
                java.time.Instant.now().plus(java.time.Duration.ofHours(2)));
        var preview = escrowService.previewCancel(itemId, late);
        var done = escrowService.cancel(itemId, late);
        assertThat(preview.outcome()).isEqualTo("REFUND").isEqualTo(done.outcome());
        assertThat(preview.refundAmount()).isEqualByComparingTo("400.00");
        assertThat(preview.payerRefunds()).isEqualTo(done.payerRefunds());
        assertLedgerBalanced();
    }

    @Test
    void hotelAndFailedFlight_twoPeople_fareAndFeeBackPerPayer_hotelHeld_12_21() {
        OrderClient.OrderItemDto hotel = new OrderClient.OrderItemDto(itemId, "HOTEL", supplier, new BigDecimal("1000.00"), "TRY");
        OrderClient.OrderItemDto air = flight(item2Id, "1670.00", "49.00", "INTERNAL");
        givenItems(hotel, air);
        // the last share's paid call: the ticket could not be issued
        when(orderClient.markSharePaid(eq(orderId), eq(shareFriend), any())).thenReturn(new OrderClient.Envelope<>(true,
                new OrderClient.OrderDto(orderId, owner, "CONFIRMED", "TRY", new BigDecimal("2719.00"), List.of(hotel, air), List.of(item2Id)), null));
        pay(shareIntentAt(shareOwner, owner, "1359.50", "0.00"));
        pay(shareIntentAt(shareFriend, friend, "1359.50", "1359.50"));

        Map<UUID, BigDecimal> refunds = refundsByIntent();
        assertThat(refunds).hasSize(2);
        for (ShareItemAllocation row : rowsOf(item2Id)) {
            assertThat(row.getStatus()).isEqualTo(EscrowStatus.REFUNDED);
            assertThat(refunds.get(row.getPaymentIntentId())).isEqualByComparingTo(row.getAmount().add(row.getServiceFeeAmount()));
        }
        assertThat(refunds.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("1719.00");
        assertThat(new LedgerService(ledgerRepo).serviceFeeBalance(orderId)).isEqualByComparingTo("0");
        assertThat(escrowStore.stream().filter(e -> e.getOrderItemId().equals(itemId)).findFirst().orElseThrow().getStatus())
                .isEqualTo(EscrowStatus.HELD);
        assertThat(rowsOf(itemId)).allSatisfy(r -> assertThat(r.getStatus()).isEqualTo(EscrowStatus.HELD));
        assertLedgerBalanced();
        assertMoneyRule();
        assertBreakdownBalanced();
    }

    @Test
    void ticketedDuffelFlight_twoPeople_refusedSeat_settledPerPayerAtFunding_secondCallChangesNothing_12_21() {
        OrderClient.OrderItemDto air = new OrderClient.OrderItemDto(itemId, "FLIGHT", flightSupplier, new BigDecimal("1670.00"), "TRY",
                new BigDecimal("1670.00"), BigDecimal.ZERO, null, new BigDecimal("49.00"), null, null, "DUFFEL", false, null,
                new BigDecimal("100.00"));
        givenItems(air);
        when(orderClient.markSharePaid(eq(orderId), eq(shareFriend), any())).thenReturn(new OrderClient.Envelope<>(true,
                new OrderClient.OrderDto(orderId, owner, "CONFIRMED", "TRY", new BigDecimal("1719.00"), List.of(air), List.of()), null));
        pay(shareIntentAt(shareOwner, owner, "859.50", "0.00"));
        pay(shareIntentAt(shareFriend, friend, "859.50", "859.50"));

        EscrowItem e = escrowStore.get(0);
        assertThat(e.getStatus()).isEqualTo(EscrowStatus.RELEASED);
        assertThat(e.getSettlementReason()).isEqualTo("TICKETING");
        assertThat(e.getSeatRefundAmount()).isEqualByComparingTo("100.00");
        verify(provider, times(2)).releaseItem(any());
        verify(provider, times(2)).refundItem(any());
        Map<UUID, BigDecimal> refunds = refundsByIntent();
        assertThat(refunds).hasSize(2);
        assertThat(refunds.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("100.00");
        assertThat(rowsOf(itemId)).allSatisfy(r -> assertThat(r.getStatus()).isEqualTo(EscrowStatus.RELEASED));
        int entries = ledgerStore.size();

        escrowService.settleTicketed(itemId, new BigDecimal("100.00")); // second call
        verify(provider, times(2)).releaseItem(any());
        verify(provider, times(2)).refundItem(any());
        assertThat(ledgerStore).hasSize(entries);
        assertLedgerBalanced();
        assertMoneyRule();
        assertBreakdownBalanced();
    }

    @Test
    void itemCancelled_givesEveryPayerHisProportion_12_10() {
        // the live case of 31.12: 152.50 in two equal shares, hotel 112.50, bus 20.00, bus 20.00; one bus cancelled
        givenOrder(new OrderClient.OrderDto(orderId, owner, "PENDING", "TRY", new BigDecimal("152.50"), List.of(
                new OrderClient.OrderItemDto(itemId, "HOTEL", supplier, new BigDecimal("112.50"), "TRY"),
                new OrderClient.OrderItemDto(item2Id, "HOTEL", supplier, new BigDecimal("20.00"), "TRY"),
                new OrderClient.OrderItemDto(UUID.randomUUID(), "HOTEL", supplier, new BigDecimal("20.00"), "TRY"))));
        pay(shareIntentAt(shareOwner, owner, "76.25", "0.00"));
        pay(shareIntentAt(shareFriend, friend, "76.25", "76.25"));
        assertThat(allocationStore).hasSize(6);
        escrowService.refund(item2Id);
        Map<UUID, BigDecimal> refunds = refundsByIntent();
        assertThat(refunds.get(intentOf(owner))).isEqualByComparingTo("10.00");
        assertThat(refunds.get(intentOf(friend))).isEqualByComparingTo("10.00");
        verify(provider, times(2)).refundItem(any());
        assertLedgerBalanced();
        assertMoneyRule();
    }

    @Test
    void statusPerPayer_onlyThePayerWhoseMoneyWentBackIsPartlyRefunded_12_14() {
        // a tiny item keeps the tiling: the 0.05 item lies in one share only
        givenOrder(order("PENDING", "0.05", "99.95"));
        pay(shareIntentAt(shareOwner, owner, "50.00", "0.00"));
        pay(shareIntentAt(shareFriend, friend, "50.00", "50.00"));
        escrowService.refund(itemId);
        UUID refundedIntent = rowsOf(itemId).get(0).getPaymentIntentId();
        assertThat(rowsOf(itemId)).hasSize(1);
        assertThat(refundsByIntent()).containsOnlyKeys(refundedIntent);
        for (UUID payer : List.of(owner, friend)) {
            PaymentIntent p = intentById(intentOf(payer));
            assertThat(p.getStatus()).as("status of %s", payer).isEqualTo(p.getId().equals(refundedIntent)
                    ? PaymentIntentStatus.PARTIALLY_REFUNDED : PaymentIntentStatus.AUTHORIZED);
        }
        assertLedgerBalanced();
        assertMoneyRule();
    }

    @Test
    void cancelPreviewAndAnswer_carryEveryPayersPart_fromTheStoredRows_12_11() {
        givenOrder(order("PENDING", "60.00", "40.00"));
        pay(shareIntentAt(shareOwner, owner, "33.34", "0.00"));
        pay(shareIntentAt(shareFriend, friend, "33.33", "33.34"));
        pay(shareIntentAt(shareFriend2, friend2, "33.33", "66.67"));
        PolicyRequest free = new PolicyRequest(com.waylo.paymentservice.domain.CancellationPolicy.FREE_CANCELLATION, null, null);

        var preview = escrowService.previewCancel(item2Id, free);
        var done = escrowService.cancel(item2Id, free);

        Map<UUID, BigDecimal> refunds = refundsByIntent();
        for (var r : List.of(preview, done)) {
            assertThat(r.payerRefunds()).hasSize(3);
            assertThat(r.payerRefunds().stream().map(com.waylo.paymentservice.dto.CancellationDtos.PayerRefund::amount)
                    .reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("40.00");
            for (UUID payer : List.of(owner, friend, friend2)) {
                assertThat(r.payerRefunds()).filteredOn(p -> p.userId().equals(payer)).singleElement()
                        .satisfies(p -> assertThat(p.amount()).isEqualByComparingTo(refunds.get(intentOf(payer))));
            }
        }
        assertLedgerBalanced();
        assertMoneyRule();
    }

    @Test
    void singlePayerCancel_hasNoPayerList() {
        givenOrder(order("PENDING", "60.00", "40.00"));
        when(orderClient.markPaid(orderId)).thenReturn(new OrderClient.Envelope<>(true, null, null));
        IntentResponse whole = intentService.createIntent(owner, "CUSTOMER", orderId);
        intentService.confirm(owner, "CUSTOMER", whole.id(), "TEST_OK");
        var done = escrowService.cancel(item2Id, new PolicyRequest(com.waylo.paymentservice.domain.CancellationPolicy.FREE_CANCELLATION, null, null));
        assertThat(done.outcome()).isEqualTo("REFUND");
        assertThat(done.payerRefunds()).isEmpty();
    }

    @Test
    void hostedShare_basketLinesAreTheStoredAllocation() {
        givenOrder(order("PENDING", "60.00", "40.00"));
        ShareIntentResponse s = shareIntentAt(shareFriend, friend, "33.33", "33.34");
        List<ShareAllocation.Part> expected = ShareAllocation.allocate(new BigDecimal("33.34"), new BigDecimal("33.33"), items6040());
        PaymentIntentService.HostedPlan plan = intentService.prepareHosted(friend, "CUSTOMER", s.intentId());
        assertThat(plan.lines()).hasSize(2);
        assertThat(plan.lines().stream().map(l -> List.<Object>of(l.orderItemId(), l.part(), l.supplierPart())).toList())
                .containsExactlyElementsOf(expected.stream().map(p -> List.<Object>of(p.orderItemId(), p.amount(), p.supplier())).toList());
        assertThat(plan.lines().stream().map(HostedBasket.Line::part).reduce(BigDecimal.ZERO, BigDecimal::add))
                .isEqualByComparingTo("33.33");
    }

    @Test
    void offsetOutsideTheTotal_is422_andNothingIsAuthorized() {
        givenOrder(order("PENDING", "60.00", "40.00"));
        ShareIntentResponse s = shareIntentAt(shareFriend, friend, "33.33", "66.68");
        assertThatThrownBy(() -> pay(s))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> assertThat(e.getRuleCode()).isEqualTo("SHARE_OFFSET_INVALID"));
        verify(provider, never()).authorize(any());
        assertThat(allocationStore).isEmpty();
    }

    @Test
    void funding_withRows_booksTheCaptureOfEveryItemPerRow() {
        fullyPaidThreeWayWithOffsets("60.00", "40.00");
        assertThat(allocationStore).hasSize(6); // 3 shares x 2 items
        assertThat(escrowStore).hasSize(2).allSatisfy(e -> {
            assertThat(e.getPaymentIntentId()).isEqualTo(intentOf(owner)); // anchor kept, as today
            assertThat(e.getProviderItemRef()).isNull();
        });
        List<LedgerEntry> captures = ledgerStore.stream()
                .filter(l -> l.getAccount() == LedgerAccount.CUSTOMER_FUNDS_HELD && l.getCreditAmount().signum() > 0).toList();
        assertThat(captures).hasSize(allocationStore.size());
        for (ShareItemAllocation row : allocationStore) {
            assertThat(captures).anySatisfy(c -> {
                assertThat(c.getCorrelationId()).isEqualTo(row.getPaymentIntentId());
                assertThat(c.getOrderItemId()).isEqualTo(row.getOrderItemId());
                assertThat(c.getCreditAmount()).isEqualByComparingTo(row.getAmount());
            });
        }
        for (UUID payer : List.of(owner, friend, friend2)) {
            BigDecimal paid = intentById(intentOf(payer)).getAmount();
            assertThat(captures.stream().filter(c -> c.getCorrelationId().equals(intentOf(payer)))
                    .map(LedgerEntry::getCreditAmount).reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo(paid);
        }
        assertLedgerBalanced();
    }

    @Test
    void release_withRows_releasesEverySharePaymentOnItsOwnItemRef() {
        fullyPaidThreeWayWithOffsets("60.00", "40.00");
        escrowService.release(itemId);
        List<ShareItemAllocation> rows = rowsOf(itemId);
        ArgumentCaptor<PaymentProvider.ReleaseRequest> rel = ArgumentCaptor.forClass(PaymentProvider.ReleaseRequest.class);
        verify(provider, times(rows.size())).releaseItem(rel.capture());
        assertThat(rel.getAllValues()).containsExactlyInAnyOrderElementsOf(rows.stream().map(r -> new PaymentProvider.ReleaseRequest(
                intentById(r.getPaymentIntentId()).getProviderPaymentId(), r.getProviderItemRef(), "TEST-SUBMERCHANT-" + supplier,
                r.getSupplierAmount(), r.commissionAmount(), "TRY")).toList());
        assertThat(rows).allSatisfy(r -> {
            assertThat(r.getStatus()).isEqualTo(EscrowStatus.RELEASED);
            assertThat(r.getSettledAt()).isNotNull();
        });
        assertThat(rowsOf(item2Id)).allSatisfy(r -> assertThat(r.getStatus()).isEqualTo(EscrowStatus.HELD));

        EscrowItem e = escrowStore.stream().filter(x -> x.getOrderItemId().equals(itemId)).findFirst().orElseThrow();
        assertThat(e.getStatus()).isEqualTo(EscrowStatus.RELEASED);
        assertThat(e.getSupplierAmount()).isEqualByComparingTo("54.00");
        List<LedgerEntry> payable = ledgerStore.stream().filter(l -> l.getAccount() == LedgerAccount.SUPPLIER_PAYABLE).toList();
        assertThat(payable).hasSize(rows.size());
        for (ShareItemAllocation r : rows) {
            assertThat(payable).anySatisfy(l -> {
                assertThat(l.getCorrelationId()).isEqualTo(r.getPaymentIntentId());
                assertThat(l.getCreditAmount()).isEqualByComparingTo(r.getSupplierAmount());
            });
        }
        assertThat(payable.stream().map(LedgerEntry::getCreditAmount).reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("54.00");
        assertLedgerBalanced();
        escrowService.release(itemId); // idempotent
        verify(provider, times(rows.size())).releaseItem(any());
    }

    @Test
    void refund_withRows_refundsEverySharePaymentOnItsOwnItemRef() {
        fullyPaidThreeWayWithOffsets("60.00", "40.00");
        escrowService.refund(item2Id);
        List<ShareItemAllocation> rows = rowsOf(item2Id);
        ArgumentCaptor<PaymentProvider.RefundRequest> ref = ArgumentCaptor.forClass(PaymentProvider.RefundRequest.class);
        verify(provider, times(rows.size())).refundItem(ref.capture());
        assertThat(ref.getAllValues()).containsExactlyInAnyOrderElementsOf(rows.stream().map(r -> new PaymentProvider.RefundRequest(
                intentById(r.getPaymentIntentId()).getProviderPaymentId(), r.getProviderItemRef(), r.getAmount(), "TRY")).toList());
        Map<UUID, BigDecimal> refunds = refundsByIntent();
        assertThat(refunds).hasSize(rows.size());
        rows.forEach(r -> assertThat(refunds.get(r.getPaymentIntentId())).isEqualByComparingTo(r.getAmount()));
        assertThat(refunds.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("40.00");
        assertThat(refunds).hasSize(3); // 12.10: every payer gets his proportion of the item back
        assertThat(refunds.get(intentOf(owner))).isBetween(new BigDecimal("13.32"), new BigDecimal("13.36"));
        assertMoneyRule();
        assertThat(rows).allSatisfy(r -> assertThat(r.getStatus()).isEqualTo(EscrowStatus.REFUNDED));
        assertThat(rowsOf(itemId)).allSatisfy(r -> assertThat(r.getStatus()).isEqualTo(EscrowStatus.HELD));
        assertLedgerBalanced();
        escrowService.refund(item2Id); // idempotent
        verify(provider, times(rows.size())).refundItem(any());
    }

    @Test
    void itemFailedAtConfirmation_withRows_refundsPerRow() {
        givenOrder(order("PENDING", "60.00", "40.00"));
        when(orderClient.markSharePaid(eq(orderId), eq(shareFriend2), any())).thenReturn(new OrderClient.Envelope<>(true,
                new OrderClient.OrderDto(orderId, owner, "CONFIRMED", "TRY", new BigDecimal("100.00"), List.of(), List.of(item2Id)), null));
        pay(shareIntentAt(shareOwner, owner, "33.34", "0.00"));
        pay(shareIntentAt(shareFriend, friend, "33.33", "33.34"));
        pay(shareIntentAt(shareFriend2, friend2, "33.33", "66.67"));
        List<ShareItemAllocation> rows = rowsOf(item2Id);
        ArgumentCaptor<PaymentProvider.RefundRequest> ref = ArgumentCaptor.forClass(PaymentProvider.RefundRequest.class);
        verify(provider, times(rows.size())).refundItem(ref.capture());
        assertThat(ref.getAllValues()).containsExactlyInAnyOrderElementsOf(rows.stream().map(r -> new PaymentProvider.RefundRequest(
                intentById(r.getPaymentIntentId()).getProviderPaymentId(), r.getProviderItemRef(), r.getAmount(), "TRY")).toList());
        assertThat(rows).allSatisfy(r -> assertThat(r.getStatus()).isEqualTo(EscrowStatus.REFUNDED));
        assertThat(escrowStore.stream().filter(e -> e.getOrderItemId().equals(item2Id)).findFirst().orElseThrow().getStatus())
                .isEqualTo(EscrowStatus.REFUNDED);
        assertLedgerBalanced();
    }

    @Test
    void unfundedRefund_marksTheRefundedIntentsRows() {
        givenOrder(order("PENDING", "60.00", "40.00"));
        pay(shareIntentAt(shareOwner, owner, "33.34", "0.00"));
        pay(shareIntentAt(shareFriend, friend, "33.33", "33.34"));
        shareIntentAt(shareFriend2, friend2, "33.33", "66.67"); // never paid
        assertThat(allocationStore).hasSize(4); // 2 paid shares x 2 items
        intentService.refundShareIntents(orderId);
        verify(provider, times(2)).cancel(any());
        verify(provider, never()).refundItem(any());
        assertThat(allocationStore).allSatisfy(r -> {
            assertThat(r.getStatus()).isEqualTo(EscrowStatus.REFUNDED);
            assertThat(r.getSettledAt()).isNotNull();
        });
        assertThat(pending()).isEqualByComparingTo("0"); // D145 follow-up: booked as pending, refunded from there
    }

    @Test
    void withoutOffset_keepsTheProRataPath_andStoresNoRows() {
        fullyPaidThreeWay("60.00", "40.00");
        assertThat(allocationStore).isEmpty();
        verify(allocations, never()).save(any());
        escrowService.release(itemId);
        ArgumentCaptor<PaymentProvider.ReleaseRequest> rel = ArgumentCaptor.forClass(PaymentProvider.ReleaseRequest.class);
        verify(provider, times(1)).releaseItem(rel.capture());
        assertThat(rel.getValue().providerPaymentId()).isEqualTo(intentById(intentOf(owner)).getProviderPaymentId());
        assertThat(rel.getValue().subMerchantAmount()).isEqualByComparingTo("54.00");
        assertLedgerBalanced();
    }

    @Test
    void singlePayer_neverTouchesShareAllocations() {
        givenOrder(order("PENDING", "60.00", "40.00"));
        when(orderClient.markPaid(orderId)).thenReturn(new OrderClient.Envelope<>(true, null, null));
        IntentResponse whole = intentService.createIntent(owner, "CUSTOMER", orderId);
        intentService.confirm(owner, "CUSTOMER", whole.id(), "TEST_OK");
        escrowService.release(itemId);
        escrowService.refund(item2Id);
        verifyNoInteractions(allocations);
        verify(provider, times(1)).releaseItem(any());
        verify(provider, times(1)).refundItem(any());
        assertLedgerBalanced();
    }

    // ---- D145 follow-up (frog 01.01.2027, seeds 797791 and 871857): shares of an open split are booked at once ----

    /** SPLIT_SHARE_PENDING balance of the order (credits - debits). */
    BigDecimal pending() {
        return ledgerStore.stream().filter(l -> l.getAccount() == LedgerAccount.SPLIT_SHARE_PENDING)
                .map(l -> l.getCreditAmount().subtract(l.getDebitAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    long pendingCreditsOf(UUID intentId) {
        return ledgerStore.stream().filter(l -> l.getAccount() == LedgerAccount.SPLIT_SHARE_PENDING && intentId.equals(l.getCorrelationId())
                && l.getCreditAmount().signum() > 0).count();
    }

    @Test
    void twoSharesPaidOneOpen_theMoneyIsBookedAsPending_notOnAnyCompany() {
        givenOrder(order("PENDING", "100.00"));
        pay(shareIntent(shareOwner, owner, "33.34"));
        pay(shareIntent(shareFriend, friend, "33.33"));
        shareIntent(shareFriend2, friend2, "33.33");
        assertThat(escrowStore).isEmpty();
        assertThat(pending()).isEqualByComparingTo("66.67");
        assertThat(ledgerStore).noneMatch(l -> l.getAccount() == LedgerAccount.SUPPLIER_PAYABLE || l.getAccount() == LedgerAccount.CUSTOMER_FUNDS_HELD
                || l.getAccount() == LedgerAccount.PLATFORM_COMMISSION || l.getAccount() == LedgerAccount.WITHHOLDING_TAX_PAYABLE);
        assertLedgerBalanced();
    }

    @Test
    void lastShareDeclines_orTheDeadlinePasses_everyShareGoesBackFromPending_andTheAccountIsZero() {
        givenOrder(order("PENDING", "100.00"));
        pay(shareIntent(shareOwner, owner, "33.34"));
        pay(shareIntent(shareFriend, friend, "33.33"));
        shareIntent(shareFriend2, friend2, "33.33"); // declines; package-booking ends the split (decline or deadline) with the same call
        intentService.refundShareIntents(orderId);
        intentService.refundShareIntents(orderId); // the deadline job after a decline changes nothing more
        assertThat(pending()).isEqualByComparingTo("0");
        assertThat(refundsByIntent().values().stream().reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("66.67");
        assertThat(pendingCreditsOf(intentOf(owner))).isEqualTo(1);
        assertLedgerBalanced();
    }

    @Test
    void funding_movesExactlyThePendingSumOnToTheEscrow_commissionOnlyAtTheFunding() {
        givenOrder(order("PENDING", "100.00"));
        pay(shareIntent(shareOwner, owner, "33.34"));
        pay(shareIntent(shareFriend, friend, "33.33"));
        assertThat(ledgerStore).noneMatch(l -> l.getAccount() == LedgerAccount.PLATFORM_COMMISSION);
        pay(shareIntent(shareFriend2, friend2, "33.33"));
        assertThat(pending()).isEqualByComparingTo("0");
        BigDecimal held = ledgerStore.stream().filter(l -> l.getAccount() == LedgerAccount.CUSTOMER_FUNDS_HELD)
                .map(LedgerEntry::getCreditAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(held).isEqualByComparingTo("100.00");
        assertThat(escrowStore).singleElement().satisfies(e -> assertThat(e.getCommissionAmount()).isEqualByComparingTo("10.00"));
        assertLedgerBalanced();
    }

    @Test
    void aShareCapturedBeforeTheDeploy_getsItsEntryAtTheFunding_nothingGoesNegative() {
        givenOrder(order("PENDING", "100.00"));
        pay(shareIntent(shareOwner, owner, "33.34"));
        pay(shareIntent(shareFriend, friend, "33.33"));
        ledgerStore.removeIf(l -> l.getAccount() == LedgerAccount.SPLIT_SHARE_PENDING || l.getAccount() == LedgerAccount.CUSTOMER_PAYMENT); // as before V28
        pay(shareIntent(shareFriend2, friend2, "33.33"));
        assertThat(pending()).isEqualByComparingTo("0");
        for (UUID payer : List.of(owner, friend, friend2)) {
            BigDecimal left = ledgerStore.stream().filter(l -> l.getAccount() == LedgerAccount.SPLIT_SHARE_PENDING && intentOf(payer).equals(l.getCorrelationId()))
                    .map(l -> l.getCreditAmount().subtract(l.getDebitAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
            assertThat(left).as("payer share").isEqualByComparingTo("0");
            assertThat(pendingCreditsOf(intentOf(payer))).isEqualTo(1);
        }
        assertLedgerBalanced();
    }

    @Test
    void aShareCapturedBeforeTheDeploy_isRefundedFromAnEntryBookedFirst() {
        givenOrder(order("PENDING", "100.00"));
        pay(shareIntent(shareOwner, owner, "33.34"));
        ledgerStore.clear(); // as before V28
        intentService.refundShareIntents(orderId);
        assertThat(pending()).isEqualByComparingTo("0");
        assertThat(refundsByIntent().get(intentOf(owner))).isEqualByComparingTo("33.34");
        assertLedgerBalanced();
    }

    @Test
    void aSharePaidTwice_isRefused_andBookedOnce() {
        givenOrder(order("PENDING", "100.00"));
        ShareIntentResponse s = shareIntent(shareFriend, friend, "33.33");
        pay(s);
        assertThatThrownBy(() -> pay(shareIntent(shareFriend, friend2, "33.33"))).isInstanceOf(RuntimeException.class);
        assertThat(pendingCreditsOf(s.intentId())).isEqualTo(1);
        assertThat(pending()).isEqualByComparingTo("33.33");
    }

    @Test
    void providerTimeout_theStateAskedAgain_booksTheShareOnce() {
        givenOrder(order("PENDING", "100.00"));
        ShareIntentResponse s = shareIntent(shareFriend, friend, "33.33");
        pay(s);
        // reconciliation asks the provider again and repeats the booking of the same intent: the key is the intent
        new LedgerService(ledgerRepo).recordSharePending(orderId, new BigDecimal("33.33"), "TRY", s.intentId());
        assertThat(pendingCreditsOf(s.intentId())).isEqualTo(1);
        assertThat(pending()).isEqualByComparingTo("33.33");
    }

    @Test
    void familySplit_sharesByPersonWithOffsets_fundsAndLeavesPendingAtZero() {
        givenOrder(order("PENDING", "60.00", "40.00"));
        pay(shareIntentAt(shareOwner, owner, "50.00", "0"));
        pay(shareIntentAt(shareFriend, friend, "30.00", "50.00"));
        assertThat(pending()).isEqualByComparingTo("80.00");
        pay(shareIntentAt(shareFriend2, friend2, "20.00", "80.00"));
        assertThat(pending()).isEqualByComparingTo("0");
        assertThat(escrowStore).hasSize(2);
        assertLedgerBalanced();
    }

    @Test
    void splitWithPromoAndPoints_discountStaysOnTheFunding_pendingIsWhatThePayersPaid() {
        // 100.00 gross, 20.00 off (promo + points, Waylo funds it): 80.00 charged, two payers of 40.00
        OrderClient.OrderItemDto item = new OrderClient.OrderItemDto(itemId, "HOTEL", supplier, new BigDecimal("80.00"), "TRY",
                new BigDecimal("100.00"), new BigDecimal("20.00"), "PLATFORM", null, null, null, null, null, null);
        givenOrder(new OrderClient.OrderDto(orderId, owner, "PENDING", "TRY", new BigDecimal("80.00"), List.of(item)));
        pay(shareIntent(shareOwner, owner, "40.00"));
        assertThat(pending()).isEqualByComparingTo("40.00");
        assertThat(ledgerStore).noneMatch(l -> l.getAccount() == LedgerAccount.PLATFORM_DISCOUNT_COST); // discount only at the funding
        pay(shareIntent(shareFriend, friend, "40.00"));
        assertThat(pending()).isEqualByComparingTo("0");
        assertThat(escrowStore).singleElement().satisfies(e -> assertThat(e.getChargedAmount()).isEqualByComparingTo("80.00"));
        assertLedgerBalanced();
    }
}
