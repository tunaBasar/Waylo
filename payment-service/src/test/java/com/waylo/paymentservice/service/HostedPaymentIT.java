package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.CrmClient;
import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.dto.CheckoutDtos;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.repository.CheckoutSessionRepository;
import com.waylo.paymentservice.repository.CommissionRateRepository;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import com.waylo.paymentservice.repository.LedgerEntryRepository;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import com.waylo.paymentservice.repository.PaymentReconciliationRepository;
import com.waylo.paymentservice.repository.ShareItemAllocationRepository;
import com.waylo.paymentservice.repository.SupplierPayoutAccountRepository;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * IYZICO-CONTRACT.md 7, hosted path end to end on the real Flyway schema with a stub marketplace provider (no network):
 * intent -> checkout (session, basket) -> callback completion -> escrow with paymentTransactionId refs and
 * provider_settled_amount -> release (approve call recorded, SUPPLIER_PAYABLE -> SUPPLIER_PAID) -> refund of the other item
 * on its own ref; the payout wallet counts only the part the provider did not pay.
 */
class HostedPaymentIT extends PayoutDbSupport {

    /** Records every call; answers like iyzico's marketplace would for the basket it was given. */
    static final class StubMarketplace implements PaymentProvider {
        final Map<String, CheckoutRequest> started = new ConcurrentHashMap<>();
        final List<ReleaseRequest> releases = new ArrayList<>();
        final List<RefundRequest> refunds = new ArrayList<>();

        @Override public String name() { return "IYZICO"; }
        @Override public boolean requiresPayoutAccount() { return true; }
        @Override public boolean hostedCheckout() { return true; }
        @Override public AuthorizeResult authorize(AuthorizeRequest request) { throw new IllegalStateException("hosted only"); }
        @Override public void releaseItem(ReleaseRequest request) { releases.add(request); }
        @Override public void refundItem(RefundRequest request) { refunds.add(request); }
        @Override public void cancel(String providerPaymentId) { throw new IllegalStateException("not expected"); }
        @Override public String upsertSubMerchant(SubMerchant request, String existingKey) { return "smk"; }

        @Override
        public CheckoutStart startCheckout(CheckoutRequest r) {
            started.put("tok-" + r.sessionId(), r);
            return new CheckoutStart("tok-" + r.sessionId(), "https://sandbox-cpp.iyzipay.com/?token=x");
        }

        @Override
        public CheckoutResult retrieveCheckout(String token, String conversationId) {
            CheckoutRequest r = started.get(token);
            List<ItemTransaction> tx = r.items().stream().map(i -> new ItemTransaction(i.orderItemId().toString(),
                    "ptx-" + i.orderItemId(), i.price(), i.subMerchantKey(), i.subMerchantPrice())).toList();
            return new CheckoutResult("SUCCESS", 1, "pay-" + r.sessionId(), r.sessionId().toString(), r.intentId().toString(),
                    r.currency(), r.amount(), r.amount(), new BigDecimal("40.00"), null, null, tx, true);
        }
    }

    private static BigDecimal sum(UUID order, String account) {
        return jdbc.queryForObject("SELECT coalesce(sum(credit_amount - debit_amount),0) FROM ledger_entries WHERE order_id=? AND account=?",
                BigDecimal.class, order, account);
    }

    @Test
    void hostedPaymentEndToEnd() {
        PaymentIntentRepository intents = ctx.getBean(PaymentIntentRepository.class);
        EscrowItemRepository escrows = ctx.getBean(EscrowItemRepository.class);
        SupplierPayoutAccountRepository payoutAccounts = ctx.getBean(SupplierPayoutAccountRepository.class);
        ShareItemAllocationRepository allocations = ctx.getBean(ShareItemAllocationRepository.class);
        LedgerService ledger = new LedgerService(ctx.getBean(LedgerEntryRepository.class));
        CommissionService commissions = new CommissionService(ctx.getBean(CommissionRateRepository.class));
        OrderClient orders = mock(OrderClient.class);
        CrmClient crm = mock(CrmClient.class);
        StubMarketplace provider = new StubMarketplace();
        TransactionTemplate tx = new TransactionTemplate(ctx.getBean(PlatformTransactionManager.class));
        PaymentIntentService intentService = new PaymentIntentService(intents, escrows, payoutAccounts, commissions, ledger, orders,
                provider, allocations, NoWithholding.service());
        EscrowService escrowService = new EscrowService(escrows, intents, payoutAccounts, ledger, provider, allocations);
        CheckoutService checkout = new CheckoutService(intentService, intents, ctx.getBean(CheckoutSessionRepository.class),
                ctx.getBean(PaymentReconciliationRepository.class), crm, provider, Clock.systemUTC(), new BigDecimal("0.05"), "",
                "http://localhost:3000/odeme/sonuc", true);

        UUID hotelOrg = UUID.randomUUID(), carOrg = UUID.randomUUID(), customer = UUID.randomUUID(), order = UUID.randomUUID();
        UUID hotel = UUID.randomUUID(), car = UUID.randomUUID();
        for (Object[] r : new Object[][]{{"HOTEL", hotelOrg}, {"CAR", carOrg}}) {
            jdbc.update("INSERT INTO commission_rates (id, vertical, supplier_organization_id, rate, valid_from) VALUES (?,?,?,0.1000,now() - interval '1 day')",
                    UUID.randomUUID(), r[0], r[1]);
            jdbc.update("INSERT INTO supplier_payout_accounts (id, organization_id, provider, sub_merchant_key, status) VALUES (?,?, 'IYZICO', ?, 'ACTIVE')",
                    UUID.randomUUID(), r[1], "smk-" + r[1]);
        }
        List<OrderClient.OrderItemDto> items = List.of(
                new OrderClient.OrderItemDto(hotel, "HOTEL", hotelOrg, new BigDecimal("1000.00"), "TRY"),
                new OrderClient.OrderItemDto(car, "CAR", carOrg, new BigDecimal("500.00"), "TRY"));
        OrderClient.OrderDto pending = new OrderClient.OrderDto(order, customer, "PENDING", "TRY", new BigDecimal("1500.00"), items);
        when(orders.getOrder(order)).thenReturn(new OrderClient.Envelope<>(true, pending, null));
        when(orders.markPaid(order)).thenReturn(new OrderClient.Envelope<>(true, pending, null));
        when(crm.buyer(customer)).thenReturn(new CrmClient.Envelope<>(true,
                new CrmClient.Buyer(customer, "Ayşe", "Yılmaz", "a@b.co", "05321234567", "Moda Cad. 1", "İstanbul"), null));

        var intent = tx.execute(s -> intentService.createIntent(customer, "CUSTOMER", order));
        assertThat(intent.checkoutMode()).isEqualTo("HOSTED_PAGE");
        var started = tx.execute(s -> checkout.start(customer, "CUSTOMER", intent.id(), new CheckoutDtos.CheckoutRequest("WEB", null),
                new CheckoutService.Origin("http", "localhost:8080", "http://x", "1.2.3.4")));
        assertThat(started.paymentPageUrl()).startsWith("https://");

        CheckoutService.Outcome outcome = tx.execute(s -> checkout.completeByToken("tok-" + started.sessionId()));
        assertThat(outcome.result()).isEqualTo("success");
        assertThat(tx.execute(s -> checkout.completeByToken("tok-" + started.sessionId())).result()).isEqualTo("success"); // second callback
        assertThat(jdbc.queryForObject("SELECT status FROM payment_intents WHERE id=?", String.class, intent.id())).isEqualTo("AUTHORIZED");
        assertThat(jdbc.queryForObject("SELECT provider_fee_amount FROM payment_intents WHERE id=?", BigDecimal.class, intent.id()))
                .isEqualByComparingTo("40.00");
        assertThat(jdbc.queryForObject("SELECT status FROM payment_checkout_sessions WHERE id=?", String.class, started.sessionId()))
                .isEqualTo("COMPLETED");
        // hotel: supplier 900.00, cap 1000 x 0.95 = 950.00 -> provider pays 900.00, wallet 0
        assertThat(jdbc.queryForObject("SELECT provider_item_ref||'|'||provider_settled_amount FROM escrow_items WHERE order_item_id=?",
                String.class, hotel)).isEqualTo("ptx-" + hotel + "|900.00");

        tx.executeWithoutResult(s -> escrowService.release(hotel));
        assertThat(provider.releases).extracting(PaymentProvider.ReleaseRequest::providerItemRef).containsExactly("ptx-" + hotel);
        assertThat(sum(order, "SUPPLIER_PAID")).isEqualByComparingTo("900.00");
        assertThat(sum(order, "SUPPLIER_PAYABLE")).isEqualByComparingTo("0");
        assertThat(jdbc.queryForObject("SELECT coalesce(sum(supplier_amount - provider_settled_amount),0) FROM escrow_items "
                + "WHERE supplier_organization_id=? AND status='RELEASED'", BigDecimal.class, hotelOrg)).isEqualByComparingTo("0");

        tx.executeWithoutResult(s -> escrowService.refund(car));
        assertThat(provider.refunds).singleElement().satisfies(r -> {
            assertThat(r.providerItemRef()).isEqualTo("ptx-" + car);
            assertThat(r.amount()).isEqualByComparingTo("500.00");
        });
        assertThat(jdbc.queryForObject("SELECT coalesce(sum(debit_amount - credit_amount),0) FROM ledger_entries WHERE order_id=?",
                BigDecimal.class, order)).isEqualByComparingTo("0");
    }
}
