package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.PaymentServiceFeeClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.UUID;

/**
 * FLIGHT-AGENT-CONTRACT.md 1.4: a flight cancelled by the airline or by Waylo (flight cancelled, schedule removed, admin
 * cancel) refunds the fare in full and the service fee too. A customer cancellation never comes here, so it keeps the fee.
 * Both calls are idempotent: a retry after a failed fee refund refunds only the fee.
 */
@Service
public class FlightCarrierCancelService {

    private static final Logger log = LoggerFactory.getLogger(FlightCarrierCancelService.class);

    private final OrderService orderService;
    private final PaymentServiceFeeClient serviceFeeClient;

    public FlightCarrierCancelService(OrderService orderService, PaymentServiceFeeClient serviceFeeClient) {
        this.orderService = orderService;
        this.serviceFeeClient = serviceFeeClient;
    }

    public void cancel(UUID orderId, String flightNumber, String message) {
        var fees = orderService.carrierCancelFlight(orderId, flightNumber, message);
        log.info("Carrier flight cancel order={} flight={} feeItems={}", orderId, flightNumber, fees.size());
        if (fees.isEmpty()) return;
        // also re-sent on a retry: payment refunds each item's fee once, so this finishes an earlier failed fee refund
        serviceFeeClient.refund(orderId, new PaymentServiceFeeClient.RefundRequest(fees.stream()
                .map(f -> new PaymentServiceFeeClient.ItemFee(f.orderItemId(), f.amount())).toList()));
    }
}
