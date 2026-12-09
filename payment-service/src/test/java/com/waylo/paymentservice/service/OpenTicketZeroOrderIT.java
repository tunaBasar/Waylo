package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.OpenTicketClient;
import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.repository.CommissionRateRepository;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import com.waylo.paymentservice.repository.LedgerEntryRepository;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import com.waylo.paymentservice.repository.ShareItemAllocationRepository;
import com.waylo.paymentservice.repository.SupplierPayoutAccountRepository;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * BUS-COMPLIANCE-CONTRACT.md 10.2 on the real Flyway schema (all CHECK constraints): a 500 TL open-ticket coupon pays a
 * 400 TL ticket. Intent of 0 -> confirm without a PSP call (ZERO- id) -> escrow 0 charged, PLATFORM discount, coupon source
 * -> release clears the coupon liability and books the 100 TL remainder as OPEN_TICKET_INCOME -> no 0 TL ledger rows.
 * Then a second coupon expires unused and the daily job moves it to income once.
 */
class OpenTicketZeroOrderIT extends PayoutDbSupport {

    private static BigDecimal sum(UUID order, String account) {
        return jdbc.queryForObject("SELECT coalesce(sum(credit_amount - debit_amount),0) FROM ledger_entries WHERE order_id=? AND account=?",
                BigDecimal.class, order, account);
    }

    @Test
    void zeroOrderPaidByCouponEndToEnd() {
        PaymentIntentRepository intents = ctx.getBean(PaymentIntentRepository.class);
        EscrowItemRepository escrows = ctx.getBean(EscrowItemRepository.class);
        SupplierPayoutAccountRepository payoutAccounts = ctx.getBean(SupplierPayoutAccountRepository.class);
        ShareItemAllocationRepository allocations = ctx.getBean(ShareItemAllocationRepository.class);
        LedgerService ledger = new LedgerService(ctx.getBean(LedgerEntryRepository.class));
        CommissionService commissions = new CommissionService(ctx.getBean(CommissionRateRepository.class));
        OrderClient orders = mock(OrderClient.class);
        PaymentProvider provider = mock(PaymentProvider.class);
        when(provider.name()).thenReturn("TEST");
        TransactionTemplate tx = new TransactionTemplate(ctx.getBean(PlatformTransactionManager.class));
        PaymentIntentService intentService = new PaymentIntentService(intents, escrows, payoutAccounts, commissions, ledger, orders, provider, allocations, NoWithholding.service());
        EscrowService escrowService = new EscrowService(escrows, intents, payoutAccounts, ledger, provider, allocations);

        UUID org = UUID.randomUUID(), customer = UUID.randomUUID(), source = UUID.randomUUID(), order = UUID.randomUUID(), item = UUID.randomUUID();
        jdbc.update("INSERT INTO commission_rates (id, vertical, supplier_organization_id, rate, valid_from) VALUES (?,'BUS',?,0.0800,now() - interval '1 day')",
                UUID.randomUUID(), org);
        // the late cancellation that issued the 500 TL coupon
        tx.executeWithoutResult(s -> ledger.recordOpenTicket(source, UUID.randomUUID(), new BigDecimal("500.00"), "TRY", UUID.randomUUID()));
        assertThat(sum(source, "OPEN_TICKET_LIABILITY")).isEqualByComparingTo("500.00");

        OrderClient.OrderItemDto dto = new OrderClient.OrderItemDto(item, "BUS", org, new BigDecimal("0.00"), "TRY",
                new BigDecimal("400.00"), new BigDecimal("400.00"), "PLATFORM", null, source, new BigDecimal("500.00"));
        OrderClient.OrderDto pending = new OrderClient.OrderDto(order, customer, "PENDING", "TRY", new BigDecimal("0.00"), List.of(dto));
        when(orders.getOrder(order)).thenReturn(new OrderClient.Envelope<>(true, pending, null));
        when(orders.markPaid(order)).thenReturn(new OrderClient.Envelope<>(true, pending, null));

        var created = tx.execute(s -> intentService.createIntent(customer, "CUSTOMER", order));
        assertThat(created.amount()).isEqualByComparingTo("0");
        var confirmed = tx.execute(s -> intentService.confirm(customer, "CUSTOMER", created.id(), "TEST_OK"));
        assertThat(confirmed.status().toString()).isEqualTo("AUTHORIZED");
        assertThat(jdbc.queryForObject("SELECT provider_payment_id FROM payment_intents WHERE order_id=?", String.class, order)).startsWith("ZERO-");
        assertThat(jdbc.queryForObject("SELECT charged_amount||'|'||discount_funded_by||'|'||open_ticket_source_order_id FROM escrow_items WHERE order_item_id=?",
                String.class, item)).isEqualTo("0.00|PLATFORM|" + source);

        tx.executeWithoutResult(s -> escrowService.release(item));
        assertThat(sum(source, "OPEN_TICKET_LIABILITY")).isEqualByComparingTo("0");
        assertThat(sum(source, "OPEN_TICKET_INCOME")).isEqualByComparingTo("100.00");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM ledger_entries WHERE debit_amount = 0 AND credit_amount = 0", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT coalesce(sum(debit_amount - credit_amount),0) FROM ledger_entries WHERE order_id IN (?,?)",
                BigDecimal.class, order, source)).isEqualByComparingTo("0");
        verify(provider, never()).authorize(any());
        verify(provider, never()).releaseItem(any());

        // an unused coupon expires: the daily job moves it to income, a rerun books nothing
        UUID source2 = UUID.randomUUID();
        tx.executeWithoutResult(s -> ledger.recordOpenTicket(source2, UUID.randomUUID(), new BigDecimal("300.00"), "TRY", UUID.randomUUID()));
        OpenTicketClient pricing = mock(OpenTicketClient.class);
        when(pricing.expired()).thenReturn(List.of(new OpenTicketClient.OpenTicket("ACIK-B", new BigDecimal("300.00"), "TRY", source2, false)));
        OpenTicketExpiryJob job = new OpenTicketExpiryJob(pricing, ledger, ctx.getBean(PlatformTransactionManager.class));
        assertThat(job.run()).isEqualByComparingTo("300.00");
        assertThat(job.run()).isEqualByComparingTo("0");
        assertThat(sum(source2, "OPEN_TICKET_LIABILITY")).isEqualByComparingTo("0");
        assertThat(sum(source2, "OPEN_TICKET_INCOME")).isEqualByComparingTo("300.00");
        Mockito.reset(pricing);
    }
}
