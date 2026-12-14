package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.client.PaymentServiceFeeClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

/**
 * Late outcome of a DUFFEL ticket (fox 08.12, DUFFEL-ADAPTER-CONTRACT.md 3.3), reported by the seat service's minute job.
 * TICKETED: the item's escrow settles in one step. FAILED: the fare was refunded by {@link OrderService#ticketingOutcome}
 * and the service fee goes back here (Waylo failed, D81). Every step is idempotent, so the seat service may repeat it.
 */
@Service
public class FlightTicketingService {

    private static final Logger log = LoggerFactory.getLogger(FlightTicketingService.class);

    private final OrderService orderService;
    private final PaymentEscrowClient escrowClient;
    private final PaymentServiceFeeClient serviceFeeClient;

    public FlightTicketingService(OrderService orderService, PaymentEscrowClient escrowClient,
                                  PaymentServiceFeeClient serviceFeeClient) {
        this.orderService = orderService;
        this.escrowClient = escrowClient;
        this.serviceFeeClient = serviceFeeClient;
    }

    public void report(UUID holdId, String status, String pnr, String ticketNumber, String airline, String failureCode) {
        report(holdId, status, pnr, ticketNumber, airline, failureCode, null);
    }

    /** seatsRefundAmount: TRY hold price of Duffel seats the airline refused (SEAT-MAP-CONTRACT.md 6.3), null when none. */
    public void report(UUID holdId, String status, String pnr, String ticketNumber, String airline, String failureCode,
                       java.math.BigDecimal seatsRefundAmount) {
        OrderService.TicketingResult r = seatsRefundAmount == null
                ? orderService.ticketingOutcome(holdId, status, pnr, ticketNumber, airline, failureCode)
                : orderService.ticketingOutcome(holdId, status, pnr, ticketNumber, airline, failureCode, seatsRefundAmount);
        if (r.orderItemId() == null) {
            log.warn("Ticketing outcome {} for hold {} matches no pending item", status, holdId);
            return;
        }
        if (r.confirmed()) {
            if (r.seatRefundAmount() != null && r.seatRefundAmount().signum() > 0) {
                escrowClient.settleTicketed(r.orderItemId(), new PaymentEscrowClient.SettleTicketed(r.seatRefundAmount()));
            } else {
                escrowClient.settleTicketed(r.orderItemId());
            }
        } else if (r.feeToRefund() != null) {
            serviceFeeClient.refund(r.orderId(), new PaymentServiceFeeClient.RefundRequest(List.of(
                    new PaymentServiceFeeClient.ItemFee(r.feeToRefund().orderItemId(), r.feeToRefund().amount()))));
        }
        log.info("Ticketing outcome {} applied to item {} of order {}", status, r.orderItemId(), r.orderId());
    }
}
