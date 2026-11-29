package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.domain.CommissionRate;
import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.domain.LedgerAccount;
import com.waylo.paymentservice.domain.LedgerEntry;
import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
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

    final List<PaymentIntent> intentStore = new ArrayList<>();
    final List<EscrowItem> escrowStore = new ArrayList<>();
    final List<LedgerEntry> ledgerStore = new ArrayList<>();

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
        lenient().when(rates.findFirstByVerticalAndSupplierOrganizationIdAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(any(), any(), any()))
                .thenReturn(Optional.empty());
        lenient().when(rates.findFirstByVerticalAndSupplierOrganizationIdIsNullAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(any(), any()))
                .thenAnswer(i -> Optional.of(rate("0.1000")));
        LedgerService ledger = new LedgerService(ledgerRepo);
        intentService = new PaymentIntentService(intents, escrows, payoutAccounts, new CommissionService(rates), ledger, orderClient, provider);
        escrowService = new EscrowService(escrows, intents, payoutAccounts, ledger, provider);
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
        return intentService.createShareIntent(orderId, new ShareIntentRequest(shareId, payer, new BigDecimal(amount), "TRY"));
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
                new ShareIntentRequest(shareFriend, friend, new BigDecimal("33.33"), "TRY")))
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
        assertThat(ledgerStore).isEmpty();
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
        assertThat(ledgerStore).isEmpty();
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
}
