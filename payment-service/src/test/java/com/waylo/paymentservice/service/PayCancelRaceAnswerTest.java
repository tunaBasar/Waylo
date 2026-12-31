package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.exception.BusinessRuleException;
import com.waylo.paymentservice.exception.ConflictException;
import com.waylo.paymentservice.exception.OrderServiceUnavailableException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

/**
 * Pay and cancel at the same moment (abuse check 01.01.2027): the order service answers the paid call with 409
 * CONCURRENT_MODIFICATION (or 422 ORDER_NOT_PAYABLE once the cancel is through). The payment is voided by the caller;
 * the customer must read a final 409 with its own code and sentence, not "service unavailable, try again".
 */
class PayCancelRaceAnswerTest {

    final UUID orderId = UUID.randomUUID();
    final OrderClient orders = mock(OrderClient.class);

    void orderIs(String status) {
        when(orders.getOrder(orderId)).thenReturn(new OrderClient.Envelope<>(true,
                new OrderClient.OrderDto(orderId, UUID.randomUUID(), status, "TRY", new BigDecimal("100.00"), List.of()), null));
    }

    @Test
    void conflictOfTheOrderServiceOnACancelledOrderIsFinal() {
        orderIs("CANCELLED");
        RuntimeException out = PaymentIntentService.finalIfCancelled(
                new OrderServiceUnavailableException("Order service returned HTTP 409"), orderId, orders); // what OrderFeignConfig makes of 409 CONCURRENT_MODIFICATION
        assertThat(out).isInstanceOfSatisfying(ConflictException.class, c -> {
            assertThat(c.getCode()).isEqualTo("ORDER_CANCELLED_NOT_CHARGED");
            assertThat(c.getMessage()).isEqualTo("Sipariş iptal edildiği için ödeme alınmadı, kartınızdan para çekilmedi.");
        });
    }

    @Test
    void notPayableBecauseCancelledIsFinalToo() {
        orderIs("CANCELLED");
        RuntimeException out = PaymentIntentService.finalIfCancelled(
                new BusinessRuleException("ORDER_NOT_PAYABLE", "Order is CANCELLED, it cannot be marked paid"), orderId, orders);
        assertThat(out).isInstanceOf(ConflictException.class);
    }

    @Test
    void aRealOutageStaysUnavailable() {
        orderIs("PENDING");
        RuntimeException outage = new OrderServiceUnavailableException("Order service returned HTTP 503");
        assertThat(PaymentIntentService.finalIfCancelled(outage, orderId, orders)).isSameAs(outage);
        when(orders.getOrder(orderId)).thenThrow(new OrderServiceUnavailableException("down"));
        assertThat(PaymentIntentService.finalIfCancelled(outage, orderId, orders)).isSameAs(outage);
    }

    @Test
    void otherRefusalsAreNotTouchedAndDoNotReadTheOrder() {
        RuntimeException expired = new ConflictException("ORDER_EXPIRED", "expired");
        assertThat(PaymentIntentService.finalIfCancelled(expired, orderId, orders)).isSameAs(expired);
        RuntimeException rejected = new BusinessRuleException("FLIGHT_REJECTED", "no seat");
        assertThat(PaymentIntentService.finalIfCancelled(rejected, orderId, orders)).isSameAs(rejected);
        verifyNoInteractions(orders);
    }
}
