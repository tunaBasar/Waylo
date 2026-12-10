package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.CrmClient;
import com.waylo.paymentservice.domain.CheckoutSession;
import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.PaymentIntentStatus;
import com.waylo.paymentservice.domain.PaymentReconciliation;
import com.waylo.paymentservice.domain.ReconciliationStatus;
import com.waylo.paymentservice.dto.CheckoutDtos;
import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.exception.ConflictException;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.provider.TestPaymentProvider;
import com.waylo.paymentservice.repository.CheckoutSessionRepository;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import com.waylo.paymentservice.repository.PaymentReconciliationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** IYZICO-CONTRACT.md 3.3 completion matrix and 3.1 checkout start, with a mocked provider (no network, no database). */
class CheckoutServiceTest {

    private static final Instant CREATED = Instant.parse("2026-12-08T09:00:00Z"); // 12:00 in Turkey
    private static final BigDecimal AMOUNT = new BigDecimal("1100.00");

    private final PaymentIntentService intentService = mock(PaymentIntentService.class);
    private final PaymentIntentRepository intents = mock(PaymentIntentRepository.class);
    private final CheckoutSessionRepository sessions = mock(CheckoutSessionRepository.class);
    private final PaymentReconciliationRepository reconciliations = mock(PaymentReconciliationRepository.class);
    private final CrmClient crm = mock(CrmClient.class);
    private final PaymentProvider provider = mock(PaymentProvider.class);

    private PaymentIntent intent;
    private CheckoutSession session;
    private UUID itemA;
    private UUID zeroItem;

    private CheckoutService service(Instant now) {
        return new CheckoutService(intentService, intents, sessions, reconciliations, crm, provider,
                Clock.fixed(now, ZoneOffset.UTC), new BigDecimal("0.05"), "", "http://localhost:3000/odeme/sonuc", true);
    }

    @BeforeEach
    void setUp() {
        intent = new PaymentIntent();
        intent.setId(UUID.randomUUID());
        intent.setOrderId(UUID.randomUUID());
        intent.setCustomerId(UUID.randomUUID());
        intent.setAmount(AMOUNT);
        intent.setCurrency("TRY");
        intent.setProvider("IYZICO");
        intent.setStatus(PaymentIntentStatus.REQUIRES_PAYMENT);
        itemA = UUID.randomUUID();
        zeroItem = UUID.randomUUID();
        session = new CheckoutSession();
        session.setId(UUID.randomUUID());
        session.setIntentId(intent.getId());
        session.setProvider("IYZICO");
        session.setProviderToken("tok-1");
        session.setClient(CheckoutSession.Client.WEB);
        session.setReturnUrl("http://localhost:3000/odeme/sonuc");
        session.setStatus(CheckoutSession.Status.OPEN);
        session.setCreatedAt(CREATED);
        session.setExpiresAt(CREATED.plusSeconds(1800));
        session.setBasketJson(JsonMapper.builder().build().writeValueAsString(new CheckoutService.StoredBasket(
                List.of(new PaymentProvider.BasketItem(itemA, "Konaklama", "Konaklama", AMOUNT, "smk-1", new BigDecimal("900.00"))),
                Map.of(zeroItem, "ZERO-ITEM-" + zeroItem))));
        when(sessions.findIdByProviderToken("tok-1")).thenReturn(Optional.of(session.getId()));
        when(sessions.findIntentIdById(session.getId())).thenReturn(Optional.of(intent.getId()));
        when(sessions.findByIdForUpdate(session.getId())).thenReturn(Optional.of(session));
        when(intents.findByIdForUpdate(intent.getId())).thenReturn(Optional.of(intent));
        when(provider.name()).thenReturn("IYZICO");
        when(provider.hostedCheckout()).thenReturn(true);
    }

    private PaymentProvider.CheckoutResult success(Integer fraud) {
        return result("SUCCESS", fraud, AMOUNT, new BigDecimal("900.00"), true);
    }

    private PaymentProvider.CheckoutResult result(String status, Integer fraud, BigDecimal itemPrice, BigDecimal subPrice, boolean sig) {
        return new PaymentProvider.CheckoutResult(status, fraud, "pay-1", session.getId().toString(), intent.getId().toString(), "TRY",
                AMOUNT, AMOUNT, new BigDecimal("31.40"), null, null,
                List.of(new PaymentProvider.ItemTransaction(itemA.toString(), "ptx-1", itemPrice, "smk-1", subPrice)), sig);
    }

    private PaymentProvider.CheckoutResult withConversationId(String conversationId) {
        return new PaymentProvider.CheckoutResult("SUCCESS", 1, "pay-1", conversationId, intent.getId().toString(), "TRY",
                AMOUNT, AMOUNT, new BigDecimal("31.40"), null, null,
                List.of(new PaymentProvider.ItemTransaction(itemA.toString(), "ptx-1", AMOUNT, "smk-1", new BigDecimal("900.00"))), true);
    }

    @Test
    void missingConversationIdInTheDetailAnswerStillCompletes() {
        when(provider.retrieveCheckout(eq("tok-1"), anyString())).thenReturn(withConversationId(null));
        assertThat(service(CREATED.plusSeconds(60)).completeByToken("tok-1").result()).isEqualTo("success");
        verify(intentService).captureHosted(eq(intent), eq("pay-1"), anyMap(), anyMap());
    }

    @Test
    void differentConversationIdIsStillAMismatch() {
        when(provider.retrieveCheckout(eq("tok-1"), anyString())).thenReturn(withConversationId(UUID.randomUUID().toString()));
        service(CREATED.plusSeconds(60)).completeByToken("tok-1");
        assertThat(intent.getFailureCode()).isEqualTo("PROVIDER_MISMATCH");
        verify(provider).cancel("pay-1");
        verify(intentService, never()).captureHosted(any(), any(), anyMap(), anyMap());
    }

    @Test
    void successCapturesWithTransactionRefsAndZeroItemRefs() {
        when(provider.retrieveCheckout(eq("tok-1"), anyString())).thenReturn(success(1));
        CheckoutService.Outcome o = service(CREATED.plusSeconds(60)).completeByToken("tok-1");
        assertThat(o.result()).isEqualTo("success");
        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<UUID, String>> refs = ArgumentCaptor.forClass(Map.class);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<UUID, BigDecimal>> settled = ArgumentCaptor.forClass(Map.class);
        verify(intentService).captureHosted(eq(intent), eq("pay-1"), refs.capture(), settled.capture());
        // 4.1: iyzico pays the sub-merchant its subMerchantPrice itself
        assertThat(settled.getValue()).containsEntry(itemA, new BigDecimal("900.00"));
        assertThat(refs.getValue()).containsEntry(itemA, "ptx-1").containsEntry(zeroItem, "ZERO-ITEM-" + zeroItem);
        assertThat(session.getStatus()).isEqualTo(CheckoutSession.Status.COMPLETED);
        assertThat(intent.getProviderFeeAmount()).isEqualByComparingTo("31.40");
        assertThat(o.redirect()).contains("result=success").contains("order=" + intent.getOrderId());
    }

    @Test
    void fraudReviewLeavesIntentProcessingAndSessionOpen() {
        when(provider.retrieveCheckout(eq("tok-1"), anyString())).thenReturn(success(0));
        CheckoutService.Outcome o = service(CREATED.plusSeconds(60)).completeByToken("tok-1");
        assertThat(o.result()).isEqualTo("processing");
        assertThat(intent.getStatus()).isEqualTo(PaymentIntentStatus.PROCESSING);
        assertThat(session.getStatus()).isEqualTo(CheckoutSession.Status.OPEN);
        verify(intentService, never()).captureHosted(any(), any(), anyMap(), anyMap());
    }

    @Test
    void failureMarksIntentFailedWithProviderCodeAndText() {
        when(provider.retrieveCheckout(eq("tok-1"), anyString())).thenReturn(new PaymentProvider.CheckoutResult("FAILURE", null, null,
                session.getId().toString(), intent.getId().toString(), null, null, null, null, "10051", "Kart limiti yetersiz",
                List.of(), true));
        CheckoutService.Outcome o = service(CREATED.plusSeconds(60)).completeByToken("tok-1");
        assertThat(o.result()).isEqualTo("failed");
        assertThat(intent.getStatus()).isEqualTo(PaymentIntentStatus.FAILED);
        assertThat(intent.getFailureCode()).isEqualTo("10051");
        assertThat(intent.getFailureMessage()).isEqualTo("Kart limiti yetersiz");
        assertThat(session.getStatus()).isEqualTo(CheckoutSession.Status.FAILED);
    }

    @Test
    void mismatchCancelsAndOpensManualReview() {
        when(provider.retrieveCheckout(eq("tok-1"), anyString())).thenReturn(result("SUCCESS", 1, AMOUNT, new BigDecimal("1000.00"), true));
        CheckoutService.Outcome o = service(CREATED.plusSeconds(60)).completeByToken("tok-1");
        assertThat(o.result()).isEqualTo("failed");
        assertThat(intent.getFailureCode()).isEqualTo("PROVIDER_MISMATCH");
        verify(provider).cancel("pay-1");
        ArgumentCaptor<PaymentReconciliation> rec = ArgumentCaptor.forClass(PaymentReconciliation.class);
        verify(reconciliations).save(rec.capture());
        assertThat(rec.getValue().getStatus()).isEqualTo(ReconciliationStatus.MANUAL_REVIEW);
        verify(intentService, never()).captureHosted(any(), any(), anyMap(), anyMap());
    }

    @Test
    void badSignatureIsAMismatch() {
        when(provider.retrieveCheckout(eq("tok-1"), anyString())).thenReturn(result("SUCCESS", 1, AMOUNT, new BigDecimal("900.00"), false));
        service(CREATED.plusSeconds(60)).completeByToken("tok-1");
        assertThat(intent.getFailureCode()).isEqualTo("PROVIDER_MISMATCH");
        verify(provider).cancel("pay-1");
        verify(intentService, never()).captureHosted(any(), any(), anyMap(), anyMap());
    }

    @Test
    void holdExpiredSameDayCancels() {
        when(provider.retrieveCheckout(eq("tok-1"), anyString())).thenReturn(success(1));
        doThrow(new ConflictException("ORDER_EXPIRED", "expired")).when(intentService).captureHosted(any(), any(), anyMap(), anyMap());
        CheckoutService.Outcome o = service(CREATED.plusSeconds(600)).completeByToken("tok-1");
        assertThat(o.result()).isEqualTo("failed");
        assertThat(intent.getFailureCode()).isEqualTo("ORDER_EXPIRED_REFUNDED");
        verify(provider).cancel("pay-1");
        verify(provider, never()).refundItem(any());
    }

    @Test
    void holdExpiredAfterMidnightRefundsEveryItem() {
        when(provider.retrieveCheckout(eq("tok-1"), anyString())).thenReturn(success(1));
        doThrow(new BusinessRuleException("ORDER_NOT_PAYABLE", "no")).when(intentService).captureHosted(any(), any(), anyMap(), anyMap());
        // 2026-12-09 00:30 in Turkey: the next day
        service(Instant.parse("2026-12-08T21:30:00Z")).completeByToken("tok-1");
        verify(provider, never()).cancel(anyString());
        ArgumentCaptor<PaymentProvider.RefundRequest> r = ArgumentCaptor.forClass(PaymentProvider.RefundRequest.class);
        verify(provider).refundItem(r.capture());
        assertThat(r.getValue().providerItemRef()).isEqualTo("ptx-1");
        assertThat(r.getValue().amount()).isEqualByComparingTo(AMOUNT);
    }

    @Test
    void secondCallbackIsIdempotent() {
        when(provider.retrieveCheckout(eq("tok-1"), anyString())).thenReturn(success(1));
        CheckoutService s = service(CREATED.plusSeconds(60));
        s.completeByToken("tok-1");
        CheckoutService.Outcome again = s.complete(session.getId());
        assertThat(again.result()).isEqualTo("success");
        verify(provider, times(1)).retrieveCheckout("tok-1", session.getId().toString());
        verify(intentService, times(1)).captureHosted(any(), any(), anyMap(), anyMap());
    }

    @Test
    void notFinishedStaysOpenThenExpires() {
        when(provider.retrieveCheckout(eq("tok-1"), anyString())).thenReturn(new PaymentProvider.CheckoutResult("INIT_THREEDS", null, null, null, null,
                null, null, null, null, null, null, List.of(), true));
        assertThat(service(CREATED.plusSeconds(300)).complete(session.getId()).result()).isEqualTo("processing");
        assertThat(session.getStatus()).isEqualTo(CheckoutSession.Status.OPEN);
        assertThat(service(CREATED.plusSeconds(1801)).complete(session.getId()).result()).isEqualTo("failed");
        assertThat(session.getStatus()).isEqualTo(CheckoutSession.Status.EXPIRED);
    }

    @Test
    void checkoutRefusedForTestButtonsAndAsksForBillingData() {
        CheckoutService buttons = new CheckoutService(intentService, intents, sessions, reconciliations, crm, new TestPaymentProvider(),
                Clock.systemUTC(), new BigDecimal("0.05"), "", "http://localhost:3000/odeme/sonuc", true);
        assertThatThrownBy(() -> buttons.start(intent.getCustomerId(), "USER", intent.getId(), null, null))
                .isInstanceOfSatisfying(ConflictException.class, e -> assertThat(e.getCode()).isEqualTo("CHECKOUT_NOT_SUPPORTED"));

        when(intentService.prepareHosted(any(), any(), any())).thenReturn(new PaymentIntentService.HostedPlan(intent,
                List.of(new HostedBasket.Line(itemA, "HOTEL", AMOUNT, BigDecimal.ZERO, "smk-1", new BigDecimal("900.00")))));
        when(crm.buyer(intent.getCustomerId())).thenReturn(new CrmClient.Envelope<>(true,
                new CrmClient.Buyer(intent.getCustomerId(), "Ayşe", "Yılmaz", "a@b.co", null, " ", null), null));
        assertThatThrownBy(() -> service(CREATED).start(intent.getCustomerId(), "USER", intent.getId(),
                new CheckoutDtos.CheckoutRequest("WEB", null), new CheckoutService.Origin("http", "localhost:8080", "x", "1.2.3.4")))
                .isInstanceOfSatisfying(BusinessRuleException.class, e -> {
                    assertThat(e.getRuleCode()).isEqualTo("BILLING_INFO_REQUIRED");
                    assertThat(e.getMessage()).isEqualTo("Ödeme için fatura bilgileriniz gerekiyor.");
                    assertThat(e.getDetails()).containsEntry("missing", List.of("phone", "address", "city"));
                });
        verify(provider, never()).startCheckout(any());
    }

    @Test
    void checkoutStartsASessionAndSupersedesTheOpenOne() {
        when(intentService.prepareHosted(any(), any(), any())).thenReturn(new PaymentIntentService.HostedPlan(intent,
                List.of(new HostedBasket.Line(itemA, "HOTEL", AMOUNT, BigDecimal.ZERO, "smk-1", new BigDecimal("900.00")))));
        when(crm.buyer(intent.getCustomerId())).thenReturn(new CrmClient.Envelope<>(true,
                new CrmClient.Buyer(intent.getCustomerId(), "Ayşe", "Yılmaz", "a@b.co", "0532 123 45 67", "Moda Cad. 1", "İstanbul"), null));
        when(sessions.findByIntentIdAndStatus(intent.getId(), CheckoutSession.Status.OPEN)).thenReturn(List.of(session));
        when(provider.startCheckout(any())).thenReturn(new PaymentProvider.CheckoutStart("tok-2", "https://sandbox-cpp.iyzipay.com/?token=tok-2"));
        CheckoutDtos.CheckoutResponse r = service(CREATED).start(intent.getCustomerId(), "USER", intent.getId(),
                new CheckoutDtos.CheckoutRequest("WEB", null), new CheckoutService.Origin("http", "localhost:8080", "x", "1.2.3.4"));
        assertThat(session.getStatus()).isEqualTo(CheckoutSession.Status.SUPERSEDED);
        assertThat(r.paymentPageUrl()).startsWith("https://sandbox-cpp.iyzipay.com");
        assertThat(r.expiresAt()).isEqualTo(CREATED.plusSeconds(1800));
        ArgumentCaptor<PaymentProvider.CheckoutRequest> req = ArgumentCaptor.forClass(PaymentProvider.CheckoutRequest.class);
        verify(provider).startCheckout(req.capture());
        assertThat(req.getValue().callbackUrl()).isEqualTo("http://localhost:8080/api/payments/hosted/callback");
        assertThat(req.getValue().buyer().gsmNumber()).isEqualTo("+905321234567");
        assertThat(req.getValue().buyer().identityNumber()).isEqualTo("11111111111");
        assertThat(req.getValue().sessionId()).isEqualTo(r.sessionId());
    }
}
