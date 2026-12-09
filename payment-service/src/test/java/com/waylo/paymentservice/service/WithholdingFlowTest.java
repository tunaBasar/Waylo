package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.domain.CommissionRate;
import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.LedgerAccount;
import com.waylo.paymentservice.domain.LedgerEntry;
import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PayoutProfile;
import com.waylo.paymentservice.domain.WithholdingTaxRate;
import com.waylo.paymentservice.dto.IntentResponse;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.provider.TestPaymentProvider;
import com.waylo.paymentservice.repository.CommissionRateRepository;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import com.waylo.paymentservice.repository.LedgerEntryRepository;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import com.waylo.paymentservice.repository.PayoutProfileRepository;
import com.waylo.paymentservice.repository.ShareItemAllocationRepository;
import com.waylo.paymentservice.repository.SupplierPayoutAccountRepository;
import com.waylo.paymentservice.repository.WithholdingTaxRateRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Capture snapshot, split check and release ledger of the e-ticaret stopajı (IYZICO-CONTRACT.md 9.1), in-memory fakes. */
@ExtendWith(MockitoExtension.class)
class WithholdingFlowTest {

    @Mock PaymentIntentRepository intents;
    @Mock EscrowItemRepository escrows;
    @Mock SupplierPayoutAccountRepository payoutAccounts;
    @Mock CommissionRateRepository rates;
    @Mock LedgerEntryRepository ledgerRepo;
    @Mock OrderClient orderClient;
    @Mock ShareItemAllocationRepository allocations;
    @Mock WithholdingTaxRateRepository taxRates;
    @Mock PayoutProfileRepository profiles;

    final List<PaymentIntent> intentStore = new ArrayList<>();
    final List<EscrowItem> escrowStore = new ArrayList<>();
    final List<LedgerEntry> ledgerStore = new ArrayList<>();

    PaymentProvider provider = new TestPaymentProvider();
    PaymentIntentService intentService;
    EscrowService escrowService;

    final UUID customer = UUID.randomUUID();
    final UUID orderId = UUID.randomUUID();
    final UUID itemId = UUID.randomUUID();
    final UUID partner = UUID.randomUUID();
    static final UUID ARCHIVE = UUID.fromString("5a1e7a2c-0000-4000-8000-000000000001");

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
        lenient().when(payoutAccounts.findByOrganizationId(any())).thenReturn(Optional.empty());
        lenient().when(rates.findFirstByVerticalAndSupplierOrganizationIdAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(any(), any(), any()))
                .thenReturn(Optional.empty());
        CommissionRate tenPercent = new CommissionRate();
        tenPercent.setRate(new BigDecimal("0.1000"));
        lenient().when(rates.findFirstByVerticalAndSupplierOrganizationIdIsNullAndValidFromLessThanEqualOrderByValidFromDescCreatedAtDesc(any(), any()))
                .thenReturn(Optional.of(tenPercent));
        lenient().when(taxRates.findFirstByValidFromLessThanEqualOrderByValidFromDesc(any()))
                .thenReturn(Optional.of(new WithholdingTaxRate(UUID.randomUUID(), LocalDate.of(2025, 1, 1), new BigDecimal("0.0100"), "test")));
        lenient().when(profiles.findByOrganizationId(any())).thenReturn(Optional.empty());
        LedgerService ledger = new LedgerService(ledgerRepo);
        WithholdingTaxService withholding = new WithholdingTaxService(taxRates, profiles, escrows, null, "",
                ARCHIVE.toString());
        intentService = new PaymentIntentService(intents, escrows, payoutAccounts, new CommissionService(rates), ledger, orderClient,
                provider, allocations, withholding);
        escrowService = new EscrowService(escrows, intents, payoutAccounts, ledger, provider, allocations);
    }

    IntentResponse paid(UUID org, String amount, String base) {
        return paid("HOTEL", org, amount, base);
    }

    IntentResponse paid(String vertical, UUID org, String amount, String base) {
        OrderClient.OrderItemDto item = new OrderClient.OrderItemDto(itemId, vertical, org, new BigDecimal(amount), "TRY",
                new BigDecimal(amount), BigDecimal.ZERO, null, null, null, null, null, null,
                base == null ? null : new BigDecimal(base));
        OrderClient.OrderDto o = new OrderClient.OrderDto(orderId, customer, "PENDING", "TRY", new BigDecimal(amount), List.of(item));
        lenient().when(orderClient.getOrder(orderId)).thenReturn(new OrderClient.Envelope<>(true, o, null));
        lenient().when(orderClient.markPaid(orderId)).thenReturn(new OrderClient.Envelope<>(true, o, null));
        IntentResponse intent = intentService.createIntent(customer, "CUSTOMER", orderId);
        return intentService.confirm(customer, "CUSTOMER", intent.id(), "TEST_OK");
    }

    @Test
    void captureSnapshotsWithholdingAndKeepsTheSplitWhole() {
        // hotel 1120.00 incl. KDV 10 % + konaklama 2 %: base 1000.00 -> stopaj 10.00
        paid(partner, "1120.00", "1000.00");
        EscrowItem e = escrowStore.get(0);
        assertThat(e.getWithholdingBase()).isEqualByComparingTo("1000.00");
        assertThat(e.getWithholdingRate()).isEqualByComparingTo("0.0100");
        assertThat(e.getWithholdingTaxAmount()).isEqualByComparingTo("10.00");
        assertThat(e.getCommissionAmount()).isEqualByComparingTo("112.00");
        assertThat(e.getSupplierAmount()).isEqualByComparingTo("998.00"); // 1008.00 - 10.00
        // chk_escrow_split: commission + supplier + withholding = gross
        assertThat(e.getCommissionAmount().add(e.getSupplierAmount()).add(e.getWithholdingTaxAmount()))
                .isEqualByComparingTo(e.getGrossAmount());
    }

    @Test
    void releaseCreditsWithholdingTaxPayableAndStaysBalanced() {
        paid(partner, "1120.00", "1000.00");
        escrowService.release(itemId);
        BigDecimal withheld = ledgerStore.stream().filter(l -> l.getAccount() == LedgerAccount.WITHHOLDING_TAX_PAYABLE)
                .map(LedgerEntry::getCreditAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(withheld).isEqualByComparingTo("10.00");
        ledgerStore.stream().collect(java.util.stream.Collectors.groupingBy(LedgerEntry::getGroupId)).values().forEach(g ->
                assertThat(g.stream().map(l -> l.getDebitAmount().subtract(l.getCreditAmount())).reduce(BigDecimal.ZERO, BigDecimal::add))
                        .isEqualByComparingTo("0"));
    }

    @Test
    void refundBeforeReleaseBooksNoWithholding() {
        paid(partner, "1120.00", "1000.00");
        escrowService.refund(itemId);
        assertThat(ledgerStore).noneMatch(l -> l.getAccount() == LedgerAccount.WITHHOLDING_TAX_PAYABLE);
    }

    @Test
    void exemptProfileAndWayloOrganisationsAreNotWithheld() {
        PayoutProfile exempt = new PayoutProfile();
        exempt.setWithholdingStatus(PayoutProfile.Withholding.EXEMPT);
        when(profiles.findByOrganizationId(partner)).thenReturn(Optional.of(exempt));
        paid(partner, "1120.00", "1000.00");
        assertThat(escrowStore.get(0).getWithholdingTaxAmount()).isEqualByComparingTo("0");
        assertThat(escrowStore.get(0).getSupplierAmount()).isEqualByComparingTo("1008.00");
    }

    @Test
    void archiveOrganisationIsNotWithheld() {
        paid(ARCHIVE, "1120.00", "1000.00");
        assertThat(escrowStore.get(0).getWithholdingTaxAmount()).isEqualByComparingTo("0");
    }

    @Test
    void flightWithoutBaseIsNotWithheld() {
        paid(partner, "1120.00", null);
        assertThat(escrowStore.get(0).getWithholdingTaxAmount()).isEqualByComparingTo("0");
        assertThat(escrowStore.get(0).getWithholdingBase()).isNull();
    }

    @Test
    void openTicketItemIsNeverWithheldAndTheLedgerStaysWhole() {
        // bus 1200.00 incl. KDV 20 %: base 1000.00, stopaj 10.00 at capture
        paid("BUS", partner, "1200.00", "1000.00");
        EscrowItem e = escrowStore.get(0);
        assertThat(e.getWithholdingTaxAmount()).isEqualByComparingTo("10.00");
        // late cancellation, before departure: open ticket, the partner gets nothing
        var policy = new com.waylo.paymentservice.dto.CancellationDtos.PolicyRequest(
                com.waylo.paymentservice.domain.CancellationPolicy.FREE_UNTIL, 12, Instant.now().plusSeconds(2 * 3600));
        assertThat(escrowService.cancel(itemId, policy).outcome()).isEqualTo("OPEN_TICKET");
        assertThat(e.getSettlementReason()).isEqualTo("CANCEL_OPEN_TICKET");
        assertThat(e.getWithholdingReversedAt()).as("snapshot marked not withheld").isNotNull();
        assertThat(ledgerStore).noneMatch(l -> l.getAccount() == LedgerAccount.WITHHOLDING_TAX_PAYABLE);
        assertThat(ledgerStore.stream().map(l -> l.getDebitAmount().subtract(l.getCreditAmount())).reduce(BigDecimal.ZERO, BigDecimal::add))
                .isEqualByComparingTo("0");
        assertThat(PartnerEarningsService.effectiveWithholding(e)).isEqualByComparingTo("0");
        // the monthly report reads only items with withholding_reversed_at null (EscrowItemRepository.findWithheldReleasedBetween)
        assertThat(WithholdingTaxService.reversible(e, Instant.now())).isFalse();
    }

    @Test
    void itemPaidWithAnOpenTicketIsWithheldAtReleaseAndReportedOnce() {
        lenient().when(ledgerRepo.findByOrderIdOrderByOccurredAtAscEntryIdAsc(any())).thenAnswer(i ->
                ledgerStore.stream().filter(l -> l.getOrderId().equals(i.getArgument(0))).toList());
        // the monthly report query (EscrowItemRepository.findWithheldReleasedBetween) over the in-memory store
        lenient().when(escrows.findWithheldReleasedBetween(any(), any())).thenAnswer(i -> {
            Instant from = i.getArgument(0);
            Instant to = i.getArgument(1);
            return escrowStore.stream().filter(e -> e.getWithholdingTaxAmount() != null && e.getWithholdingTaxAmount().signum() > 0
                    && e.getReleasedAt() != null && !e.getReleasedAt().isBefore(from) && e.getReleasedAt().isBefore(to)
                    && e.getWithholdingReversedAt() == null && !"CANCEL_OPEN_TICKET".equals(e.getSettlementReason())).toList();
        });

        // 1) bus 1200.00 (base 1000.00, stopaj 10.00 at capture) cancelled late: open ticket of 1200.00, partner gets nothing
        paid("BUS", partner, "1200.00", "1000.00");
        var policy = new com.waylo.paymentservice.dto.CancellationDtos.PolicyRequest(
                com.waylo.paymentservice.domain.CancellationPolicy.FREE_UNTIL, 12, Instant.now().plusSeconds(2 * 3600));
        assertThat(escrowService.cancel(itemId, policy).outcome()).isEqualTo("OPEN_TICKET");

        // 2) the coupon pays 1200.00 of a 1500.00 hotel of the same partner (PLATFORM-funded discount), base 1250.00 -> 12.50
        UUID order2 = UUID.randomUUID();
        UUID item2 = UUID.randomUUID();
        OrderClient.OrderItemDto it = new OrderClient.OrderItemDto(item2, "HOTEL", partner, new BigDecimal("300.00"), "TRY",
                new BigDecimal("1500.00"), new BigDecimal("1200.00"), "PLATFORM", null, orderId, new BigDecimal("1200.00"),
                null, null, new BigDecimal("1250.00"));
        OrderClient.OrderDto o = new OrderClient.OrderDto(order2, customer, "PENDING", "TRY", new BigDecimal("300.00"), List.of(it));
        lenient().when(orderClient.getOrder(order2)).thenReturn(new OrderClient.Envelope<>(true, o, null));
        lenient().when(orderClient.markPaid(order2)).thenReturn(new OrderClient.Envelope<>(true, o, null));
        IntentResponse intent = intentService.createIntent(customer, "CUSTOMER", order2);
        intentService.confirm(customer, "CUSTOMER", intent.id(), "TEST_OK");
        EscrowItem used = escrowStore.stream().filter(e -> e.getOrderItemId().equals(item2)).findFirst().orElseThrow();
        assertThat(used.getWithholdingTaxAmount()).isEqualByComparingTo("12.50");
        assertThat(used.getSupplierAmount()).isEqualByComparingTo("1337.50"); // 1500 - 150 commission - 12.50

        escrowService.release(item2);

        // ledger: every group balanced, the whole ledger nets to zero, the coupon liability is cleared
        ledgerStore.stream().collect(java.util.stream.Collectors.groupingBy(LedgerEntry::getGroupId)).values().forEach(g ->
                assertThat(g.stream().map(l -> l.getDebitAmount().subtract(l.getCreditAmount())).reduce(BigDecimal.ZERO, BigDecimal::add))
                        .isEqualByComparingTo("0"));
        assertThat(ledgerStore.stream().map(l -> l.getDebitAmount().subtract(l.getCreditAmount())).reduce(BigDecimal.ZERO, BigDecimal::add))
                .isEqualByComparingTo("0");
        assertThat(new LedgerService(ledgerRepo).openTicketLiability(orderId)).isEqualByComparingTo("0");
        // only the paid partner's item books stopaj: 12.50, nothing for the open-ticket bus item
        BigDecimal payable = ledgerStore.stream().filter(l -> l.getAccount() == LedgerAccount.WITHHOLDING_TAX_PAYABLE)
                .map(l -> l.getCreditAmount().subtract(l.getDebitAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(payable).isEqualByComparingTo("12.50");
        assertThat(ledgerStore.stream().filter(l -> l.getAccount() == LedgerAccount.WITHHOLDING_TAX_PAYABLE)
                .allMatch(l -> order2.equals(l.getOrderId()))).isTrue();

        // report of the release month: one row for the partner, the coupon item only, equal to the ledger
        WithholdingTaxService.Report r = new WithholdingTaxService(taxRates, profiles, escrows, null, "", ARCHIVE.toString())
                .report(java.time.YearMonth.from(used.getReleasedAt().atZone(WithholdingTaxService.ISTANBUL)));
        assertThat(r.rows()).hasSize(1);
        assertThat(r.rows().get(0).organizationId()).isEqualTo(partner);
        assertThat(r.rows().get(0).itemCount()).isEqualTo(1);
        assertThat(r.rows().get(0).base()).isEqualByComparingTo("1250.00");
        assertThat(r.rows().get(0).withheld()).isEqualByComparingTo("12.50");
        assertThat(r.totalWithheld()).isEqualByComparingTo(payable);
    }

    @Test
    void sameMonthRefundAfterReleaseReversesOnceNextMonthDoesNot() {
        paid(partner, "1120.00", "1000.00");
        EscrowItem e = escrowStore.get(0);
        // released 15.12.2026 10:00 Istanbul
        e.setReleasedAt(Instant.parse("2026-12-15T07:00:00Z"));
        escrowService.reverseWithholdingIfSameMonth(e, UUID.randomUUID(), Instant.parse("2026-12-31T20:59:00Z")); // 23:59 Istanbul
        assertThat(e.getWithholdingReversedAt()).isNotNull();
        long reversals = ledgerStore.stream().filter(l -> l.getAccount() == LedgerAccount.WITHHOLDING_TAX_PAYABLE
                && l.getDebitAmount().signum() > 0).count();
        assertThat(reversals).isEqualTo(1);
        escrowService.reverseWithholdingIfSameMonth(e, UUID.randomUUID(), Instant.parse("2026-12-31T20:59:30Z"));
        assertThat(ledgerStore.stream().filter(l -> l.getAccount() == LedgerAccount.WITHHOLDING_TAX_PAYABLE
                && l.getDebitAmount().signum() > 0).count()).isEqualTo(1);

        EscrowItem late = new EscrowItem();
        late.setWithholdingTaxAmount(new BigDecimal("10.00"));
        late.setReleasedAt(Instant.parse("2026-12-15T07:00:00Z"));
        // 31.12.2026 21:00Z = 01.01.2027 00:00 Istanbul: next month, no correction
        assertThat(WithholdingTaxService.reversible(late, Instant.parse("2026-12-31T21:00:00Z"))).isFalse();
    }
}
