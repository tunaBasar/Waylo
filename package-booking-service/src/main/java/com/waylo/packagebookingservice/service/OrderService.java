package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.dto.HotelOrderCreateRequest;
import com.waylo.packagebookingservice.dto.CarOrderCreateRequest;
import com.waylo.packagebookingservice.dto.BusOrderCreateRequest;
import com.waylo.packagebookingservice.dto.InternalOrderResponse;
import com.waylo.packagebookingservice.dto.OrderCreateRequest;
import com.waylo.packagebookingservice.dto.OrderResponse;
import com.waylo.packagebookingservice.dto.VoucherResponse;

import java.util.List;
import java.util.UUID;

public interface OrderService {

    OrderResponse create(UUID actorUserId, OrderCreateRequest request);

    OrderResponse createHotelOrder(UUID actorUserId, HotelOrderCreateRequest request);
    OrderResponse createCarOrder(UUID actorUserId, CarOrderCreateRequest request);

    OrderResponse createBusOrder(UUID actorUserId, BusOrderCreateRequest request);

    OrderResponse createFlightOrder(UUID actorUserId, com.waylo.packagebookingservice.dto.FlightOrderCreateRequest request);

    /** PACKAGE-ORDER-CONTRACT.md: one order, N items of any vertical, compensation on a failed hold. */
    OrderResponse createPackageOrder(UUID actorUserId, com.waylo.packagebookingservice.dto.PackageOrderCreateRequest request);

    OrderResponse getById(UUID actorUserId, UUID orderId);

    /** Owner only. QR payloads of the order's items. */
    List<VoucherResponse> getVouchers(UUID actorUserId, UUID orderId);

    List<OrderResponse> listOwn(UUID actorUserId);

    /** Owner only. What cancelling right now would refund, per item, computed from the stored policy snapshots. */
    com.waylo.packagebookingservice.dto.CancellationPreviewResponse cancellationPreview(UUID actorUserId, UUID orderId);

    OrderResponse cancel(UUID actorUserId, UUID orderId, Long expectedVersion);

    /** ITEM-CANCEL-CONTRACT.md (D105): owner only, what cancelling one HOTEL/CAR/BUS item would refund now. */
    com.waylo.packagebookingservice.dto.CancelQuoteResponse itemCancelQuote(UUID actorUserId, UUID orderId, UUID itemId);

    /** ITEM-CANCEL-CONTRACT.md (D105): owner only, cancels one HOTEL/CAR/BUS item of a confirmed order at once. */
    com.waylo.packagebookingservice.dto.CancelQuoteResponse itemCancel(UUID actorUserId, UUID orderId, UUID itemId);

    /** BUS-COMPLIANCE section 5.4: bus company cancelled the trip; full refund of the given bus holds, carrier text to the customer. */
    void carrierCancelBus(UUID orderId, java.util.Collection<UUID> busHoldIds, String message);

    /** DECISIONS-3112 8.4: the travel agency cancelled a departure; full refund of the given tour holds (seller path). */
    void agencyCancelTour(UUID orderId, java.util.Collection<UUID> tourHoldIds, String message);

    /**
     * FLIGHT-AGENT-CONTRACT.md 1.4: the airline or Waylo cancelled the flight (flightNumber null = every flight item).
     * Full fare refund whatever the policy says; the items are marked carrier_cancelled. Returns the service fees of every
     * carrier-cancelled item of the order (also earlier ones, so a retry finishes a failed fee refund; payment is idempotent).
     */
    java.util.List<CarrierFee> carrierCancelFlight(UUID orderId, String flightNumber, String message);

    record CarrierFee(UUID orderItemId, java.math.BigDecimal amount) { }

    /**
     * Late outcome of a DUFFEL ticket whose first try ended TICKETING_UNKNOWN (DUFFEL-ADAPTER-CONTRACT.md 3.3, fox 08.12).
     * CONFIRMED: PNR and tickets on the item, confirmation mail. FAILED: fare refunded from escrow, Turkish reason mailed;
     * the returned fee is refunded by the caller (Waylo failed, D81). Idempotent: an item no longer pending returns nothing.
     * Returns the item id (null when no pending item holds this hold) and the fee to refund (null when none).
     */
    default TicketingResult ticketingOutcome(UUID holdId, String status, String pnr, String ticketNumber, String airline,
                                             String failureCode) {
        return ticketingOutcome(holdId, status, pnr, ticketNumber, airline, failureCode, null);
    }

    /** seatsRefundAmount (SEAT-MAP-CONTRACT.md 6.3): TRY hold price of Duffel seats the airline refused, null when none. */
    TicketingResult ticketingOutcome(UUID holdId, String status, String pnr, String ticketNumber, String airline,
                                     String failureCode, java.math.BigDecimal seatsRefundAmount);

    /** seatRefundAmount: TRY hold price of refused seats, sent to settle-ticketed (payment scales it to the charged share). */
    record TicketingResult(UUID orderId, UUID orderItemId, boolean confirmed, CarrierFee feeToRefund,
                           java.math.BigDecimal seatRefundAmount) {
        public TicketingResult(UUID orderId, UUID orderItemId, boolean confirmed, CarrierFee feeToRefund) {
            this(orderId, orderItemId, confirmed, feeToRefund, null);
        }
    }

    /** Internal (payment-service): authoritative order with item amounts. */
    InternalOrderResponse getInternal(UUID orderId);

    /** CONFIRMED, not-cancelled FLIGHT items of a flight number, optionally limited to a UTC departure date. */
    java.util.List<com.waylo.packagebookingservice.dto.FlightAffectedItem> findAffectedFlightItems(String flightNumber, java.time.LocalDate departureDate);

    /** Internal (payment-service): money is in escrow. Confirms hotel holds and sets CONFIRMED. Idempotent. */
    InternalOrderResponse markPaid(UUID orderId);

    /**
     * RM-27: expires a PENDING order whose holds ran out before {@code cutoff}. Locks the row (skip locked), re-checks the state,
     * releases holds and the pricing reservation, writes ORDER_EXPIRED. Returns false when nothing was done (idempotent).
     */
    boolean expireIfStale(UUID orderId, java.time.Instant cutoff);

    /** Split ended unpaid (expired or cancelled by the owner): PENDING order -> CANCELLED, holds and pricing released. No-op otherwise. */
    void cancelForSplit(UUID orderId);
}
