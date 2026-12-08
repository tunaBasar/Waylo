package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.OpenTicketClient;
import com.waylo.paymentservice.domain.LedgerAccount;
import com.waylo.paymentservice.domain.LedgerEntry;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.repository.LedgerEntryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** BUS-COMPLIANCE-CONTRACT.md 10.2: coupon liability cleared on use, lost remainder and expired coupons become income, zero orders. */
class OpenTicketSettlementTest {

    private final LedgerEntryRepository repo = mock(LedgerEntryRepository.class);
    private final List<LedgerEntry> rows = new ArrayList<>();
    private final LedgerService ledger = new LedgerService(repo);
    private final UUID source = UUID.randomUUID();
    private final UUID corr = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        when(repo.save(any())).thenAnswer(i -> { rows.add(i.getArgument(0)); return i.getArgument(0); });
        when(repo.findByOrderIdOrderByOccurredAtAscEntryIdAsc(any())).thenAnswer(i -> rows.stream()
                .filter(r -> r.getOrderId().equals(i.getArgument(0))).toList());
        // the late cancellation that issued a 150,00 TL coupon
        ledger.recordOpenTicket(source, UUID.randomUUID(), new BigDecimal("150.00"), "TRY", corr);
    }

    private BigDecimal sum(LedgerAccount a) {
        return rows.stream().filter(r -> r.getAccount() == a).map(r -> r.getCreditAmount().subtract(r.getDebitAmount()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    @Test
    void couponUseClearsLiability_andALostRemainderIsIncome() {
        UUID usedItem = UUID.randomUUID();
        ledger.recordOpenTicketUse(source, usedItem, new BigDecimal("100.00"), new BigDecimal("150.00"), "TRY", corr);
        ledger.recordOpenTicketUse(source, usedItem, new BigDecimal("100.00"), new BigDecimal("150.00"), "TRY", corr); // replay
        assertThat(ledger.openTicketLiability(source)).isEqualByComparingTo("0");
        assertThat(sum(LedgerAccount.PLATFORM_DISCOUNT_COST)).isEqualByComparingTo("100.00"); // offsets the release's discount cost
        assertThat(sum(LedgerAccount.OPEN_TICKET_INCOME)).isEqualByComparingTo("50.00");
    }

    @Test
    void expiredUnusedCouponBecomesIncome_once() {
        assertThat(ledger.recordOpenTicketExpiry(source, "TRY", corr)).isEqualByComparingTo("150.00");
        assertThat(ledger.recordOpenTicketExpiry(source, "TRY", corr)).isEqualByComparingTo("0");
        assertThat(ledger.openTicketLiability(source)).isEqualByComparingTo("0");
        assertThat(sum(LedgerAccount.OPEN_TICKET_INCOME)).isEqualByComparingTo("150.00");
    }

    @Test
    void ledgerStaysBalanced() {
        ledger.recordOpenTicketUse(source, UUID.randomUUID(), new BigDecimal("150.00"), new BigDecimal("150.00"), "TRY", corr);
        BigDecimal debits = rows.stream().map(LedgerEntry::getDebitAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal credits = rows.stream().map(LedgerEntry::getCreditAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(debits).isEqualByComparingTo(credits);
        assertThat(rows).allMatch(r -> r.getDebitAmount().signum() > 0 || r.getCreditAmount().signum() > 0); // no 0 legs
    }

    @Test
    void zeroAmountCaptureWritesNothing() {
        int before = rows.size();
        ledger.recordCapture(UUID.randomUUID(), UUID.randomUUID(), BigDecimal.ZERO.setScale(2), "TRY", corr);
        assertThat(rows).hasSize(before);
    }

    @Test
    void zeroPaymentNeverCallsTheProvider() {
        PaymentProvider provider = mock(PaymentProvider.class);
        var auth = ZeroPayment.authorized(UUID.randomUUID());
        assertThat(auth.success()).isTrue();
        assertThat(ZeroPayment.isZeroPayment(auth.providerPaymentId())).isTrue();
        ZeroPayment.releaseItem(provider, new PaymentProvider.ReleaseRequest(auth.providerPaymentId(), null, "k",
                BigDecimal.ZERO, BigDecimal.ZERO, "TRY"));
        ZeroPayment.refundItem(provider, new PaymentProvider.RefundRequest(auth.providerPaymentId(), null, BigDecimal.ZERO, "TRY"));
        ZeroPayment.cancel(provider, auth.providerPaymentId());
        verifyNoInteractions(provider);
        ZeroPayment.cancel(provider, "pay-1");
        verify(provider).cancel("pay-1");
    }

    @Test
    void dailyJobMovesOnlyUnusedExpiredCoupons() {
        OpenTicketClient client = mock(OpenTicketClient.class);
        when(client.expired()).thenReturn(List.of(
                new OpenTicketClient.OpenTicket("ACIK-A", new BigDecimal("150.00"), "TRY", source, false),
                new OpenTicketClient.OpenTicket("ACIK-B", new BigDecimal("80.00"), "TRY", UUID.randomUUID(), true)));
        OpenTicketExpiryJob job = new OpenTicketExpiryJob(client, ledger, mock(PlatformTransactionManager.class));
        assertThat(job.run()).isEqualByComparingTo("150.00");
        assertThat(job.run()).isEqualByComparingTo("0"); // rerun books nothing
    }
}
