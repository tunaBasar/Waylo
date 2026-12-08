package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.PaymentServiceFeeClient;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** FLIGHT-AGENT-CONTRACT.md 1.4: airline or Waylo cancel refunds the fare and then the service fee of those items only. */
class FlightCarrierCancelServiceTest {

    private final OrderService orderService = mock(OrderService.class);
    private final PaymentServiceFeeClient feeClient = mock(PaymentServiceFeeClient.class);
    private final FlightCarrierCancelService service = new FlightCarrierCancelService(orderService, feeClient);

    @Test
    void refundsFareThenTheFeeOfEachCancelledItem() {
        UUID id = UUID.randomUUID();
        UUID item = UUID.randomUUID();
        when(orderService.carrierCancelFlight(id, "WY1", "iptal"))
                .thenReturn(List.of(new OrderService.CarrierFee(item, new BigDecimal("49.00"))));

        service.cancel(id, "WY1", "iptal");

        InOrder o = inOrder(orderService, feeClient);
        o.verify(orderService).carrierCancelFlight(id, "WY1", "iptal");
        ArgumentCaptor<PaymentServiceFeeClient.RefundRequest> req = ArgumentCaptor.forClass(PaymentServiceFeeClient.RefundRequest.class);
        o.verify(feeClient).refund(eq(id), req.capture());
        assertThat(req.getValue().items()).containsExactly(new PaymentServiceFeeClient.ItemFee(item, new BigDecimal("49.00")));
    }

    @Test
    void noFeeItemsNoCall() {
        UUID id = UUID.randomUUID();
        when(orderService.carrierCancelFlight(id, null, null)).thenReturn(List.of());

        service.cancel(id, null, null);

        verifyNoInteractions(feeClient);
    }

    @Test
    void fareRefundFailureSkipsFee() {
        UUID id = UUID.randomUUID();
        when(orderService.carrierCancelFlight(id, null, null)).thenThrow(new IllegalStateException("escrow down"));

        org.assertj.core.api.Assertions.assertThatThrownBy(() -> service.cancel(id, null, null))
                .isInstanceOf(IllegalStateException.class);
        verify(feeClient, never()).refund(any(), any());
    }
}
