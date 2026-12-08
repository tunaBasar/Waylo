package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.PaymentIntent;
import com.waylo.paymentservice.domain.Vertical;
import com.waylo.paymentservice.provider.PaymentProvider;
import com.waylo.paymentservice.repository.CommissionRateRepository;
import com.waylo.paymentservice.repository.PaymentIntentRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** FLIGHT-AGENT-CONTRACT.md sections 1.3-1.5: no flight commission, fee refund only what is left, once. */
class ServiceFeeRefundServiceTest {

    private final LedgerService ledger = mock(LedgerService.class);
    private final PaymentIntentRepository intents = mock(PaymentIntentRepository.class);
    private final PaymentProvider provider = mock(PaymentProvider.class);
    private final com.waylo.paymentservice.repository.EscrowItemRepository escrowItems =
            mock(com.waylo.paymentservice.repository.EscrowItemRepository.class);
    private final com.waylo.paymentservice.repository.ShareItemAllocationRepository allocations =
            mock(com.waylo.paymentservice.repository.ShareItemAllocationRepository.class);
    private final ServiceFeeRefundService service = new ServiceFeeRefundService(ledger, intents, provider, escrowItems, allocations);
    private final UUID orderId = UUID.randomUUID();

    @Test
    void refundsTheFeeOfTheCancelledItemOnly() {
        PaymentIntent intent = new PaymentIntent();
        intent.setId(UUID.randomUUID());
        intent.setProviderPaymentId("pay-1");
        intent.setCurrency("TRY");
        UUID item = UUID.randomUUID();
        when(intents.findByOrderId(orderId)).thenReturn(Optional.of(intent));
        when(ledger.serviceFeeBalance(orderId)).thenReturn(new BigDecimal("98.00")); // two legs booked

        var r = service.refund(orderId, List.of(new ServiceFeeRefundService.ItemFee(item, new BigDecimal("49.00"))));

        assertThat(r.refunded()).isEqualByComparingTo("49.00");
        ArgumentCaptor<PaymentProvider.RefundRequest> req = ArgumentCaptor.forClass(PaymentProvider.RefundRequest.class);
        verify(provider).refundItem(req.capture());
        assertThat(req.getValue().amount()).isEqualByComparingTo("49.00");
        verify(ledger).recordServiceFeeRefund(eq(orderId), eq(item), eq(new BigDecimal("49.00")), eq("TRY"), eq(intent.getId()));
    }

    @Test
    void itemAlreadyRefundedIsSkipped() {
        PaymentIntent intent = new PaymentIntent();
        intent.setCurrency("TRY");
        UUID item = UUID.randomUUID();
        when(intents.findByOrderId(orderId)).thenReturn(Optional.of(intent));
        when(ledger.serviceFeeBalance(orderId)).thenReturn(new BigDecimal("49.00"));
        when(ledger.serviceFeeRefunded(orderId, item)).thenReturn(true);

        assertThat(service.refund(orderId, List.of(new ServiceFeeRefundService.ItemFee(item, new BigDecimal("49.00")))).refunded())
                .isEqualByComparingTo("0");
        verifyNoInteractions(provider);
    }

    @Test
    void neverMoreThanStillBooked() {
        PaymentIntent intent = new PaymentIntent();
        intent.setCurrency("TRY");
        when(intents.findByOrderId(orderId)).thenReturn(Optional.of(intent));
        when(ledger.serviceFeeBalance(orderId)).thenReturn(new BigDecimal("30.00"));

        var r = service.refund(orderId, List.of(new ServiceFeeRefundService.ItemFee(UUID.randomUUID(), new BigDecimal("49.00")),
                new ServiceFeeRefundService.ItemFee(UUID.randomUUID(), new BigDecimal("49.00"))));

        assertThat(r.refunded()).isEqualByComparingTo("30.00");
        verify(provider, times(1)).refundItem(any());
    }

    @Test
    void nothingLeftMeansNoSecondRefund() {
        PaymentIntent intent = new PaymentIntent();
        intent.setCurrency("TRY");
        when(intents.findByOrderId(orderId)).thenReturn(Optional.of(intent));
        when(intents.findByOrderIdAndShareIdIsNotNull(orderId)).thenReturn(List.of());
        when(ledger.serviceFeeBalance(orderId)).thenReturn(BigDecimal.ZERO);

        assertThat(service.refund(orderId, List.of(new ServiceFeeRefundService.ItemFee(UUID.randomUUID(), BigDecimal.TEN))).refunded())
                .isEqualByComparingTo("0");
        verifyNoInteractions(provider);
        verify(ledger, never()).recordServiceFeeRefund(any(), any(), any(), any(), any());
    }

    @Test
    void flightHasNoCommissionEvenWithoutARateRow() {
        CommissionService commissions = new CommissionService(mock(CommissionRateRepository.class));
        assertThat(commissions.resolveRate(Vertical.FLIGHT, UUID.randomUUID(), Instant.now())).isEqualByComparingTo("0");
    }
}
