package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.domain.LedgerAccount;
import com.waylo.paymentservice.domain.LedgerEntry;
import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
import com.waylo.paymentservice.domain.Vertical;
import com.waylo.paymentservice.exception.ConflictException;
import com.waylo.paymentservice.exception.OrderNotFoundException;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import com.waylo.paymentservice.repository.LedgerEntryRepository;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** PERSONA-FIXES-CONTRACT 10.2: one order's money, totals computed on the server. */
class AdminOrderMoneyServiceTest {

    PaymentIntentRepository intents = mock(PaymentIntentRepository.class);
    EscrowItemRepository escrow = mock(EscrowItemRepository.class);
    LedgerEntryRepository ledger = mock(LedgerEntryRepository.class);
    AdminOrderMoneyService service = new AdminOrderMoneyService(intents, escrow, ledger);
    UUID order = UUID.fromString("8d6fb3f9-1111-4222-8333-444455556666");

    private PaymentIntent intent(String amount, PaymentIntentStatus status, UUID share) {
        PaymentIntent p = new PaymentIntent();
        p.setId(UUID.randomUUID());
        p.setOrderId(order);
        p.setShareId(share);
        p.setCustomerId(UUID.randomUUID());
        p.setAmount(new BigDecimal(amount));
        p.setCurrency("TRY");
        p.setStatus(status);
        p.setProvider("IYZICO");
        return p;
    }

    private EscrowItem item(Vertical v, EscrowStatus status, String charged, String commission, String supplier, UUID intentId) {
        EscrowItem e = new EscrowItem();
        e.setOrderId(order);
        e.setOrderItemId(UUID.randomUUID());
        e.setPaymentIntentId(intentId);
        e.setVertical(v);
        e.setSupplierOrganizationId(UUID.randomUUID());
        e.setGrossAmount(new BigDecimal(charged));
        e.setChargedAmount(new BigDecimal(charged));
        e.setCommissionRate(new BigDecimal("0.0800"));
        e.setCommissionAmount(new BigDecimal(commission));
        e.setSupplierAmount(new BigDecimal(supplier));
        e.setCurrency("TRY");
        e.setStatus(status);
        return e;
    }

    private LedgerEntry leg(LedgerAccount account, String debit, String credit, UUID correlation) {
        return new LedgerEntry(UUID.randomUUID(), Instant.now(), order, null, account, new BigDecimal(debit), new BigDecimal(credit),
                "TRY", correlation, "test");
    }

    private void stub(List<PaymentIntent> ps, List<EscrowItem> items, List<LedgerEntry> legs) {
        when(intents.findOrderIdsByPrefix("8d6fb3f9%")).thenReturn(List.of(order.toString()));
        when(intents.findByOrderIdOrderByCreatedAtAsc(order)).thenReturn(ps);
        when(escrow.findByOrderId(order)).thenReturn(items);
        when(ledger.findByOrderIdOrderByOccurredAtAscEntryIdAsc(order)).thenReturn(legs);
    }

    @Test
    void splitOrder_twoPayers_7575_each_balances() {
        UUID share = UUID.randomUUID();
        PaymentIntent a = intent("7575.00", PaymentIntentStatus.PARTIALLY_RELEASED, share);
        PaymentIntent b = intent("7575.00", PaymentIntentStatus.PARTIALLY_RELEASED, share);
        EscrowItem bus = item(Vertical.BUS, EscrowStatus.RELEASED, "3600.00", "288.00", "3312.00", a.getId());
        EscrowItem hotel = item(Vertical.HOTEL, EscrowStatus.HELD, "11550.00", "1155.00", "10395.00", a.getId());
        stub(List.of(a, b), List.of(bus, hotel), List.of());

        var r = service.money("8D6FB3F9");

        assertThat(r.orderId()).isEqualTo(order);
        assertThat(r.payments()).hasSize(2).allSatisfy(p -> {
            assertThat(p.split()).isTrue();
            assertThat(p.amount()).isEqualByComparingTo("7575.00");
        });
        assertThat(r.payments().get(0).payerId()).isNotEqualTo(r.payments().get(1).payerId());
        assertThat(r.totals().collected()).isEqualByComparingTo("15150.00");
        assertThat(r.totals().commission()).isEqualByComparingTo("288.00");
        assertThat(r.totals().supplierShare()).isEqualByComparingTo("3312.00");
        assertThat(r.totals().stillHeld()).isEqualByComparingTo("11550.00");
        assertThat(r.balanced()).isTrue();
        assertThat(r.difference()).isEqualByComparingTo("0");
    }

    @Test
    void refundedOrder_collectedEqualsRefunded_andPayerSeesTheRefund() {
        PaymentIntent p = intent("1500.00", PaymentIntentStatus.REFUNDED, null);
        EscrowItem bus = item(Vertical.BUS, EscrowStatus.REFUNDED, "1500.00", "120.00", "1367.50", p.getId());
        bus.setSettlementReason("CANCEL_REFUND");
        stub(List.of(p), List.of(bus), List.of(
                leg(LedgerAccount.CUSTOMER_FUNDS_HELD, "1500.00", "0.00", p.getId()),
                leg(LedgerAccount.CUSTOMER_REFUND, "0.00", "1500.00", p.getId())));

        var r = service.money(order.toString());

        assertThat(r.totals().refunded()).isEqualByComparingTo("1500.00");
        assertThat(r.totals().commission()).isEqualByComparingTo("0");
        assertThat(r.totals().supplierShare()).isEqualByComparingTo("0");
        assertThat(r.payments().get(0).refundedAmount()).isEqualByComparingTo("1500.00");
        assertThat(r.items().get(0).supplierAmount()).isEqualByComparingTo("1367.50");
        assertThat(r.balanced()).isTrue();
        assertThat(r.ledger()).hasSize(2);
    }

    @Test
    void flightWithServiceFee_feeIsItsOwnPart() {
        PaymentIntent p = intent("2049.00", PaymentIntentStatus.RELEASED, null);
        EscrowItem flight = item(Vertical.FLIGHT, EscrowStatus.RELEASED, "2000.00", "0.00", "0.00", p.getId());
        flight.setSettlementReason("TICKETING");
        stub(List.of(p), List.of(flight), List.of(
                leg(LedgerAccount.CUSTOMER_PAYMENT, "49.00", "0.00", p.getId()),
                leg(LedgerAccount.PLATFORM_SERVICE_FEE, "0.00", "49.00", p.getId())));

        var r = service.money("8d6fb3f9");

        assertThat(r.totals().serviceFee()).isEqualByComparingTo("49.00");
        assertThat(r.totals().supplierSettlement()).isEqualByComparingTo("2000.00");
        assertThat(r.payments().get(0).serviceFeeAmount()).isEqualByComparingTo("49.00");
        assertThat(r.balanced()).isTrue();
    }

    @Test
    void missingPart_isReportedInKurus() {
        PaymentIntent p = intent("1000.00", PaymentIntentStatus.RELEASED, null);
        EscrowItem car = item(Vertical.CAR, EscrowStatus.RELEASED, "1000.00", "100.00", "899.99", p.getId());
        stub(List.of(p), List.of(car), List.of());

        var r = service.money("8d6fb3f9");

        assertThat(r.balanced()).isFalse();
        assertThat(r.difference()).isEqualByComparingTo("0.01");
    }

    @Test
    void voidedBeforeFunding_countsAsCollectedAndFullyRefunded_12_13() {
        // a split that expired: both share payments were voided at the provider, nothing reached escrow or the ledger
        PaymentIntent a = intent("76.25", PaymentIntentStatus.REFUNDED, UUID.randomUUID());
        PaymentIntent b = intent("76.25", PaymentIntentStatus.REFUNDED, UUID.randomUUID());
        PaymentIntent unpaid = intent("76.25", PaymentIntentStatus.CANCELLED, UUID.randomUUID());
        stub(List.of(a, b, unpaid), List.of(), List.of());

        var r = service.money("8d6fb3f9");

        assertThat(r.totals().collected()).isEqualByComparingTo("152.50");
        assertThat(r.totals().refunded()).isEqualByComparingTo("152.50");
        assertThat(r.payments().get(0).refundedAmount()).isEqualByComparingTo("76.25");
        assertThat(r.payments().get(1).refundedAmount()).isEqualByComparingTo("76.25");
        assertThat(r.payments().get(2).refundedAmount()).isEqualByComparingTo("0");
        assertThat(r.balanced()).isTrue();
    }

    @Test
    void partlyRefunded_onlyForThePayerWhoseMoneyWentBack_12_14() {
        // live 31.12: one bus cancelled, the tiling had put it on the owner only; both intents carry PARTIALLY_REFUNDED
        UUID share = UUID.randomUUID();
        PaymentIntent owner = intent("76.25", PaymentIntentStatus.PARTIALLY_REFUNDED, share);
        PaymentIntent friend = intent("76.25", PaymentIntentStatus.PARTIALLY_REFUNDED, UUID.randomUUID());
        EscrowItem hotel = item(Vertical.HOTEL, EscrowStatus.HELD, "112.50", "11.25", "101.25", owner.getId());
        EscrowItem bus = item(Vertical.BUS, EscrowStatus.REFUNDED, "20.00", "1.60", "18.40", owner.getId());
        EscrowItem bus2 = item(Vertical.BUS, EscrowStatus.HELD, "20.00", "1.60", "18.40", owner.getId());
        stub(List.of(owner, friend), List.of(hotel, bus, bus2), List.of(
                leg(LedgerAccount.CUSTOMER_FUNDS_HELD, "0.00", "76.25", owner.getId()),
                leg(LedgerAccount.CUSTOMER_FUNDS_HELD, "0.00", "76.25", friend.getId()),
                leg(LedgerAccount.CUSTOMER_FUNDS_HELD, "20.00", "0.00", owner.getId()),
                leg(LedgerAccount.CUSTOMER_REFUND, "0.00", "20.00", owner.getId())));

        var r = service.money("8d6fb3f9");

        assertThat(r.payments().get(0).status()).isEqualTo(PaymentIntentStatus.PARTIALLY_REFUNDED);
        assertThat(r.payments().get(0).refundedAmount()).isEqualByComparingTo("20.00");
        assertThat(r.payments().get(1).status()).isEqualTo(PaymentIntentStatus.AUTHORIZED);
        assertThat(r.payments().get(1).refundedAmount()).isEqualByComparingTo("0");
        // collected = refunded + held, to the kuruş
        assertThat(r.totals().collected()).isEqualByComparingTo("152.50");
        assertThat(r.totals().refunded().add(r.totals().stillHeld())).isEqualByComparingTo("152.50");
        assertThat(r.balanced()).isTrue();
    }

    @Test
    void unknownCode_is404_andAmbiguousCode_is409WithTheIds() {
        when(intents.findOrderIdsByPrefix("aaaaaaaa%")).thenReturn(List.of());
        assertThatThrownBy(() -> service.money("aaaaaaaa")).isInstanceOf(OrderNotFoundException.class)
                .hasMessage("Bu numarayla sipariş bulunamadı.");
        assertThatThrownBy(() -> service.money("not-an-id")).isInstanceOf(OrderNotFoundException.class);
        String other = "8d6fb3f9-9999-4222-8333-444455556666";
        when(intents.findOrderIdsByPrefix("8d6fb3f9%")).thenReturn(List.of(order.toString(), other));
        assertThatThrownBy(() -> service.money("8d6fb3f9")).isInstanceOfSatisfying(ConflictException.class, ex -> {
            assertThat(ex.getCode()).isEqualTo("ORDER_CODE_AMBIGUOUS");
            assertThat(ex.getDetails().get("orderIds")).isEqualTo(List.of(order.toString(), other));
        });
    }

    private LedgerEntry legIn(UUID group, LedgerAccount account, String debit, String credit, UUID correlation) {
        return new LedgerEntry(group, Instant.now(), order, null, account, new BigDecimal(debit), new BigDecimal(credit), "TRY", correlation, "test");
    }

    /** D145 follow-up (seed 797791): nine of ten shares paid, the split still open: "Bölüşmede bekleyen", balanced. */
    @Test
    void openSplit_paidSharesArePending_andTheOrderBalances() {
        UUID share = UUID.randomUUID();
        PaymentIntent a = intent("740.00", PaymentIntentStatus.AUTHORIZED, share);
        PaymentIntent b = intent("740.00", PaymentIntentStatus.AUTHORIZED, UUID.randomUUID());
        UUID g1 = UUID.randomUUID(), g2 = UUID.randomUUID();
        stub(List.of(a, b), List.of(), List.of(
                legIn(g1, LedgerAccount.CUSTOMER_PAYMENT, "740.00", "0", a.getId()), legIn(g1, LedgerAccount.SPLIT_SHARE_PENDING, "0", "740.00", a.getId()),
                legIn(g2, LedgerAccount.CUSTOMER_PAYMENT, "740.00", "0", b.getId()), legIn(g2, LedgerAccount.SPLIT_SHARE_PENDING, "0", "740.00", b.getId())));

        var r = service.money("8d6fb3f9");

        assertThat(r.totals().collected()).isEqualByComparingTo("1480.00");
        assertThat(r.totals().splitPending()).isEqualByComparingTo("1480.00");
        assertThat(r.totals().stillHeld()).isEqualByComparingTo("0");
        assertThat(r.balanced()).isTrue();
    }

    /** The split ended unfunded: the shares went back from the pending account; refunded, pending 0, balanced. */
    @Test
    void endedSplit_refundsFromPending_areRefunded_andTheOrderBalances() {
        PaymentIntent a = intent("740.00", PaymentIntentStatus.REFUNDED, UUID.randomUUID());
        UUID g1 = UUID.randomUUID(), g2 = UUID.randomUUID();
        stub(List.of(a), List.of(), List.of(
                legIn(g1, LedgerAccount.CUSTOMER_PAYMENT, "740.00", "0", a.getId()), legIn(g1, LedgerAccount.SPLIT_SHARE_PENDING, "0", "740.00", a.getId()),
                legIn(g2, LedgerAccount.SPLIT_SHARE_PENDING, "740.00", "0", a.getId()), legIn(g2, LedgerAccount.CUSTOMER_REFUND, "0", "740.00", a.getId())));

        var r = service.money("8d6fb3f9");

        assertThat(r.totals().refunded()).isEqualByComparingTo("740.00");
        assertThat(r.totals().splitPending()).isEqualByComparingTo("0");
        assertThat(r.payments().get(0).refundedAmount()).isEqualByComparingTo("740.00");
        assertThat(r.balanced()).isTrue();
    }
}
