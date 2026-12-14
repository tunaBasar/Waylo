package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.client.SupplierLedgerClient;
import com.waylo.flightseatinventoryservice.domain.SupplierHold;
import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.exception.ConflictException;
import com.waylo.flightseatinventoryservice.exception.ServiceUnavailableException;
import com.waylo.flightseatinventoryservice.repository.SupplierHoldRepository;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.*;
import com.waylo.flightseatinventoryservice.supplier.fx.TcmbFxService;
import feign.FeignException;
import feign.Request;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/** Search, hold, ticket steps, release and refund of the Duffel adapter (DUFFEL-ADAPTER-CONTRACT.md 2, 3, 8). */
class DuffelFlightSupplierTest {

    static final Instant NOW = Instant.parse("2026-12-20T09:00:00Z");
    static final UUID ORDER = UUID.randomUUID();
    static final TcmbFxService.Rate USD = new TcmbFxService.Rate("USD", new BigDecimal("51.046800"), LocalDate.of(2026, 12, 8));

    FakeDuffelTransport transport = new FakeDuffelTransport();
    DuffelClient client = new DuffelClient(transport, 8000);
    TcmbFxService fx = mock(TcmbFxService.class);
    DuffelOfferCodec codec = new DuffelOfferCodec("test-secret");
    SupplierHoldRepository holds = mock(SupplierHoldRepository.class);
    SupplierLedgerClient ledger = mock(SupplierLedgerClient.class);
    com.waylo.flightseatinventoryservice.client.PackageTicketingClient packageTicketing =
            mock(com.waylo.flightseatinventoryservice.client.PackageTicketingClient.class);
    Map<UUID, SupplierHold> db = new HashMap<>();
    DuffelFlightSupplier supplier;

    @BeforeEach
    void setUp() {
        supplier = new DuffelFlightSupplier(client, fx, codec, holds, ledger, packageTicketing, Clock.fixed(NOW, ZoneOffset.UTC),
                BigDecimal.ZERO, 10, 15, 120);
        when(fx.rate("USD")).thenReturn(Optional.of(USD));
        when(holds.saveAndFlush(any(SupplierHold.class))).thenAnswer(i -> {
            SupplierHold h = i.getArgument(0);
            db.put(h.getId(), h);
            return h;
        });
        when(holds.findById(any())).thenAnswer(i -> Optional.ofNullable(db.get((UUID) i.getArgument(0))));
        when(holds.existsById(any())).thenAnswer(i -> db.containsKey((UUID) i.getArgument(0)));
        when(holds.findByIdempotencyKey(anyString())).thenAnswer(i -> db.values().stream()
                .filter(h -> h.getIdempotencyKey().equals(i.getArgument(0))).findFirst());
    }

    String offerId(String duffelId, String tryTotal, String supplierTotal) {
        return codec.encode(new DuffelOfferCodec.Token(duffelId, new BigDecimal(tryTotal), "USD",
                new BigDecimal(supplierTotal), USD.rate(), USD.date(), NOW.plusSeconds(300)));
    }

    HoldCommand cmd(String offerId, String key) {
        return new HoldCommand(offerId, null, "Çağlar", "Öztürk", UUID.randomUUID(), key, ORDER.toString(), null, null,
                null, "MALE", LocalDate.of(1990, 1, 2), "caglar@example.com", "+905321234567", "U1234567", "TR",
                LocalDate.of(2030, 1, 1));
    }

    FlightHold instantHold() {
        transport.on("GET /air/offers/off_0000AEdGRhtp5AUUdJqMxo", 200, "offer.json");
        return supplier.hold(cmd(offerId("off_0000AEdGRhtp5AUUdJqMxo", "5227.20", "102.40"), "key-1"));
    }

    static FeignException feign(int status) {
        Request req = Request.create(Request.HttpMethod.POST, "/internal/supplier-payouts", Map.of(), null,
                StandardCharsets.UTF_8, null);
        return FeignException.errorStatus("payout", feign.Response.builder().status(status).request(req)
                .headers(Map.of()).body("{}", StandardCharsets.UTF_8).build());
    }

    // ---------- search ----------

    @Test
    void searchSortsByPriceDropsTooSoonAndPricesInTry() {
        transport.on("POST /air/offer_requests", 201, "offer_request.json");
        List<FlightOffer> offers = supplier.searchOffers(new OfferSearch("IST", "LHR", LocalDate.of(2026, 12, 22), 1));
        assertEquals(2, offers.size()); // off_too_soon departs inside the 120 min sales cutoff
        assertEquals(new BigDecimal("2552.34"), offers.get(0).totalAmount()); // 50 x 51.0468
        assertTrue(offers.get(0).offerId().startsWith("DFL."));
    }

    @Test
    void noFxRateHidesAllDuffelOffers() {
        when(fx.rate("USD")).thenReturn(Optional.empty());
        transport.on("POST /air/offer_requests", 201, "offer_request.json");
        assertTrue(supplier.searchOffers(new OfferSearch("IST", "LHR", LocalDate.of(2026, 12, 22), 1)).isEmpty());
    }

    @Test
    void moreThanNineAdultsAreUnsupported() {
        BusinessRuleException e = assertThrows(BusinessRuleException.class,
                () -> supplier.searchOffers(new OfferSearch("IST", "LHR", LocalDate.of(2026, 12, 22), 10)));
        assertEquals("PASSENGER_COUNT_UNSUPPORTED", e.getRuleCode());
    }

    @Test
    void repriceWithDifferentTryTotalIsFareChanged() {
        transport.on("GET /air/offers/", 200, "offer.json");
        ConflictException e = assertThrows(ConflictException.class,
                () -> supplier.getOffer(offerId("off_0000AEdGRhtp5AUUdJqMxo", "5000.00", "98.00")));
        assertEquals("FARE_CHANGED", e.getCode());
        assertTrue(e.getMessage().contains("5227.20"));
    }

    @Test
    void goneOfferIsOfferExpired() {
        transport.on("GET /air/offers/", 422, "error_offer_gone.json");
        assertEquals("OFFER_EXPIRED", assertThrows(ConflictException.class,
                () -> supplier.getOffer(offerId("off_x", "5227.20", "102.40"))).getCode());
    }

    // ---------- hold ----------

    @Test
    void instantOfferKeepsLocalHoldOnlyAndIsIdempotent() {
        FlightHold h = instantHold();
        assertEquals("HELD", h.status());
        assertEquals("DUFFEL", h.supplier());
        assertEquals("CAGLAR", h.passengerFirstName());
        assertEquals("OZTURK", h.passengerLastName());
        assertEquals(new BigDecimal("5227.20"), h.totalAmount());
        assertEquals("USD", h.supplierCurrency());
        assertEquals(new BigDecimal("102.40"), h.supplierAmount());
        assertTrue(h.international());
        assertEquals(2, h.segments().size());
        assertEquals(NOW.plusSeconds(15 * 60), h.expiresAt());
        assertEquals(0, transport.count("POST /air/orders"));

        FlightHold again = supplier.hold(cmd(offerId("off_0000AEdGRhtp5AUUdJqMxo", "5227.20", "102.40"), "key-1"));
        assertEquals(h.holdId(), again.holdId());
        assertEquals(1, transport.count("GET /air/offers/"));
    }

    @Test
    void holdableOfferCreatesDuffelHoldOrderAndFollowsPaymentDeadline() {
        transport.on("GET /air/offers/", 200, "offer_hold.json").on("POST /air/orders", 201, "order_hold.json");
        FlightHold h = supplier.hold(cmd(offerId("off_0000HOLD00000000000001", "2041.88", "40.00"), "key-h"));
        assertEquals(1, transport.count("POST /air/orders"));
        // payment_required_by of the order (09:00) is sooner than now + 15 min and the offer expiry
        assertEquals(Instant.parse("2026-12-20T09:00:00Z"), h.expiresAt());
        assertFalse(h.international());
        assertEquals("ord_0000HOLD000000000001", supplier.supplierOrderRef(h.holdId()));
        assertNull(db.get(h.holdId()).getPassportNumber());
        assertEquals("567", db.get(h.holdId()).getPassportLast3());
    }

    @Test
    void holdRepricesBeforeAcceptingPassenger() {
        transport.on("GET /air/offers/", 200, "offer.json");
        ConflictException e = assertThrows(ConflictException.class,
                () -> supplier.hold(cmd(offerId("off_0000AEdGRhtp5AUUdJqMxo", "5000.00", "98.00"), "k")));
        assertEquals("FARE_CHANGED", e.getCode());
        assertTrue(db.isEmpty());
    }

    // ---------- ticket ----------

    @Test
    void ticketDebitsBalanceBeforeTheOrder() {
        FlightHold h = instantHold();
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json")
                .on("POST /air/orders", 201, "order_instant.json");
        FlightHold t = supplier.issueTicket(h.holdId());
        assertEquals("CONFIRMED", t.status());
        assertEquals("RZPNX8", t.pnr());
        assertEquals("1252328312807", t.ticketNumber());
        assertNull(db.get(h.holdId()).getPassportNumber(), "passport number dropped once Duffel has it");
        // offer.json does not require documents: no passport is kept, so there is no masked view (hold test covers ***567)
        assertNull(t.identityNumber());
        verify(ledger).payout(argThat(m -> m.idempotencyKey().equals("duffel-ticket-" + h.holdId())
                && m.amount().compareTo(new BigDecimal("102.40")) == 0 && m.currency().equals("USD")
                && m.orderId().equals(ORDER)));
        verify(ledger, never()).credit(any());
        // the order pays the latest supplier total
        String body = transport.calls.stream().filter(c -> c.method().equals("POST") && c.path().equals("/air/orders"))
                .findFirst().orElseThrow().body();
        assertTrue(body.contains("\"amount\":\"102.40\""));
    }

    @Test
    void insufficientBalanceStopsBeforeAnyTicket() {
        FlightHold h = instantHold();
        doThrow(feign(422)).when(ledger).payout(any());
        BusinessRuleException e = assertThrows(BusinessRuleException.class, () -> supplier.issueTicket(h.holdId()));
        assertEquals("SUPPLIER_BALANCE_INSUFFICIENT", e.getRuleCode());
        assertEquals(0, transport.count("POST /air/orders"));
        assertEquals(0, transport.count("GET /air/orders"));
    }

    @Test
    void failureAfterDebitCreditsTheSupplierBack() {
        FlightHold h = instantHold();
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json")
                .on("POST /air/orders", 422, "error_offer_gone.json");
        ConflictException e = assertThrows(ConflictException.class, () -> supplier.issueTicket(h.holdId()));
        assertEquals("OFFER_EXPIRED", e.getCode());
        verify(ledger).credit(argThat(m -> m.idempotencyKey().equals("duffel-ticket-credit-" + h.holdId())
                && m.amount().compareTo(new BigDecimal("102.40")) == 0));
    }

    @Test
    void higherSupplierPriceAtTicketingIsFareChangedAndCredited() {
        FlightHold h = instantHold();
        SupplierHold stored = db.get(h.holdId());
        stored.setSupplierAmount(new BigDecimal("100.00")); // the offer now costs 102.40
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json");
        assertEquals("FARE_CHANGED", assertThrows(ConflictException.class, () -> supplier.issueTicket(h.holdId())).getCode());
        verify(ledger).credit(any());
        assertEquals(0, transport.count("POST /air/orders"));
    }

    @Test
    void timeoutLeavesTicketingUnknownWithoutCreditOrRefundThenJobConfirms() {
        FlightHold h = instantHold();
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json").timeout("POST /air/orders");
        FlightHold pending = supplier.issueTicket(h.holdId()); // no exception: the payment must not be rolled back
        assertEquals("TICKETING_UNKNOWN", pending.status());
        assertEquals(SupplierHold.Status.TICKETING_UNKNOWN, db.get(h.holdId()).getStatus());
        assertNotNull(db.get(h.holdId()).getTicketingStartedAt());
        verify(ledger, never()).credit(any());

        // the order did exist at Duffel: the minute job finds it by offer id, creates nothing new and tells package-booking
        FakeDuffelTransport second = new FakeDuffelTransport();
        second.on("GET /air/orders?offer_id=", 200, "order_list_one.json");
        when(holds.findByStatus(SupplierHold.Status.TICKETING_UNKNOWN)).thenAnswer(i -> db.values().stream()
                .filter(x -> x.getStatus() == SupplierHold.Status.TICKETING_UNKNOWN).toList());
        when(holds.findByTicketingNotifiedFalse()).thenAnswer(i -> db.values().stream().filter(x -> !x.isTicketingNotified()).toList());
        DuffelFlightSupplier job = new DuffelFlightSupplier(new DuffelClient(second, 8000), fx, codec, holds, ledger,
                packageTicketing, Clock.fixed(NOW.plusSeconds(120), ZoneOffset.UTC), BigDecimal.ZERO, 10, 15, 120);
        assertEquals(1, job.resolveUnknownTickets());
        assertEquals(SupplierHold.Status.CONFIRMED, db.get(h.holdId()).getStatus());
        assertEquals("RZPNX8", db.get(h.holdId()).getPnr());
        assertEquals(0, second.count("POST /air/orders"));
        verify(packageTicketing).report(eq(h.holdId()), argThat(o -> o.status().equals("CONFIRMED") && o.pnr().equals("RZPNX8")));
        assertTrue(db.get(h.holdId()).isTicketingNotified());
    }

    @Test
    void noOrderThirtyMinutesAfterTheFirstTryFailsAndCreditsTheSupplier() {
        FlightHold h = instantHold();
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json").timeout("POST /air/orders");
        supplier.issueTicket(h.holdId());
        when(holds.findByStatus(SupplierHold.Status.TICKETING_UNKNOWN)).thenAnswer(i -> db.values().stream()
                .filter(x -> x.getStatus() == SupplierHold.Status.TICKETING_UNKNOWN).toList());
        when(holds.findByTicketingNotifiedFalse()).thenAnswer(i -> db.values().stream().filter(x -> !x.isTicketingNotified()).toList());

        DuffelFlightSupplier early = new DuffelFlightSupplier(client, fx, codec, holds, ledger, packageTicketing,
                Clock.fixed(NOW.plusSeconds(29 * 60), ZoneOffset.UTC), BigDecimal.ZERO, 10, 15, 120);
        assertEquals(0, early.resolveUnknownTickets());
        assertEquals(SupplierHold.Status.TICKETING_UNKNOWN, db.get(h.holdId()).getStatus());
        verify(packageTicketing, never()).report(any(), any());

        DuffelFlightSupplier late = new DuffelFlightSupplier(client, fx, codec, holds, ledger, packageTicketing,
                Clock.fixed(NOW.plusSeconds(30 * 60), ZoneOffset.UTC), BigDecimal.ZERO, 10, 15, 120);
        assertEquals(1, late.resolveUnknownTickets());
        assertEquals(SupplierHold.Status.FAILED, db.get(h.holdId()).getStatus());
        verify(ledger).credit(argThat(m -> m.idempotencyKey().equals("duffel-ticket-credit-" + h.holdId())));
        verify(packageTicketing).report(eq(h.holdId()), argThat(o -> o.status().equals("FAILED")
                && "SUPPLIER_UNAVAILABLE".equals(o.failureCode())));
    }

    @Test
    void failedReportIsRetriedNextRun() {
        FlightHold h = instantHold();
        SupplierHold s = db.get(h.holdId());
        s.setStatus(SupplierHold.Status.CONFIRMED);
        s.setTicketingNotified(false);
        when(holds.findByStatus(SupplierHold.Status.TICKETING_UNKNOWN)).thenReturn(List.of());
        when(holds.findByTicketingNotifiedFalse()).thenAnswer(i -> db.values().stream().filter(x -> !x.isTicketingNotified()).toList());
        doThrow(new RuntimeException("down")).doNothing().when(packageTicketing).report(any(), any());
        supplier.resolveUnknownTickets();
        assertFalse(s.isTicketingNotified());
        supplier.resolveUnknownTickets();
        assertTrue(s.isTicketingNotified());
        verify(packageTicketing, times(2)).report(eq(h.holdId()), any());
    }

    @Test
    void confirmIsIdempotent() {
        FlightHold h = instantHold();
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json")
                .on("POST /air/orders", 201, "order_instant.json");
        supplier.issueTicket(h.holdId());
        FlightHold again = supplier.issueTicket(h.holdId());
        assertEquals("CONFIRMED", again.status());
        verify(ledger, times(1)).payout(any());
        assertEquals(1, transport.count("POST /air/orders"));
    }

    @Test
    void holdOrderIsPaidWithPayments() {
        transport.on("GET /air/offers/", 200, "offer_hold.json").on("POST /air/orders", 201, "order_hold.json");
        Clock early = Clock.fixed(Instant.parse("2026-12-20T08:40:00Z"), ZoneOffset.UTC);
        DuffelFlightSupplier s = new DuffelFlightSupplier(client, fx, codec, holds, ledger, packageTicketing, early, BigDecimal.ZERO, 10, 15, 120);
        String id = codec.encode(new DuffelOfferCodec.Token("off_0000HOLD00000000000001", new BigDecimal("2041.88"), "USD",
                new BigDecimal("40.00"), USD.rate(), USD.date(), Instant.parse("2026-12-20T08:45:00Z")));
        FlightHold h = s.hold(cmd(id, "key-pay"));
        transport.on("GET /air/orders/ord_0000HOLD000000000001", 200, "order_hold.json")
                .on("GET /air/orders/ord_0000HOLD000000000001", 200, "order_hold_paid.json")
                .on("POST /air/payments", 201, "payment.json");
        FlightHold t = s.issueTicket(h.holdId());
        assertEquals(1, transport.count("POST /air/payments"));
        assertEquals("CONFIRMED", t.status());
        assertEquals("1250000000001", t.ticketNumber());
    }

    // ---------- release ----------

    static final String HOLD_ORDER = "GET /air/orders/ord_0000HOLD000000000001";

    /** A hold whose Duffel hold order payment ended unknown (POST /air/payments 500), as the job finds it. */
    SupplierHold unknownHoldOrder() {
        FlightHold h = instantHold();
        SupplierHold s = db.get(h.holdId());
        s.setDuffelOrderId("ord_0000HOLD000000000001");
        s.setSupplierAmount(new BigDecimal("40.00"));
        s.setStatus(SupplierHold.Status.TICKETING_UNKNOWN);
        s.setTicketingStartedAt(NOW);
        s.setTicketingNotified(false);
        when(holds.findByStatus(SupplierHold.Status.TICKETING_UNKNOWN)).thenAnswer(i -> db.values().stream()
                .filter(x -> x.getStatus() == SupplierHold.Status.TICKETING_UNKNOWN).toList());
        when(holds.findByTicketingNotifiedFalse()).thenAnswer(i -> db.values().stream().filter(x -> !x.isTicketingNotified()).toList());
        when(holds.findBySupplierCreditPendingTrue()).thenAnswer(i -> db.values().stream()
                .filter(SupplierHold::isSupplierCreditPending).toList());
        return s;
    }

    @Test
    void paidHoldOrderWithDocumentsIsConfirmedByOrderIdWithoutPaying() {
        SupplierHold s = unknownHoldOrder();
        transport.on(HOLD_ORDER, 200, "order_hold_paid.json");
        assertEquals(1, supplier.resolveUnknownTickets());
        assertEquals(SupplierHold.Status.CONFIRMED, s.getStatus());
        assertEquals("1250000000001", s.getTicketNumbers());
        assertEquals(0, transport.count("GET /air/orders?offer_id="));
        assertEquals(0, transport.count("POST /air/payments"));
        verify(packageTicketing).report(eq(s.getId()), argThat(o -> o.status().equals("CONFIRMED")));
    }

    DuffelFlightSupplier at(long seconds) {
        return new DuffelFlightSupplier(client, fx, codec, holds, ledger, packageTicketing,
                Clock.fixed(NOW.plusSeconds(seconds), ZoneOffset.UTC), BigDecimal.ZERO, 10, 15, 120);
    }

    @Test
    void paidHoldOrderWithoutDocumentsIsNeverFailedAtThirtyMinutesButWarnedAndCheckedHourly() {
        SupplierHold s = unknownHoldOrder();
        transport.on(HOLD_ORDER, 200, "order_hold_paid_no_docs.json");
        assertEquals(0, at(29 * 60).resolveUnknownTickets());
        assertNull(s.getTicketingLateWarnedAt());
        assertEquals(0, at(30 * 60).resolveUnknownTickets());
        assertEquals(SupplierHold.Status.TICKETING_UNKNOWN, s.getStatus(), "D98: no FAILED at 30 minutes");
        assertEquals(NOW.plusSeconds(30 * 60), s.getTicketingLateWarnedAt());
        long reads = transport.count(HOLD_ORDER);
        at(50 * 60).resolveUnknownTickets(); // inside the hour: not read again
        assertEquals(reads, transport.count(HOLD_ORDER));
        at(91 * 60).resolveUnknownTickets(); // an hour later: read again
        assertEquals(reads + 1, transport.count(HOLD_ORDER));
        assertEquals(0, transport.count("POST /air/order_cancellations"));
        verify(ledger, never()).credit(any());
        verify(packageTicketing, never()).report(any(), any());
    }

    @Test
    void lateTicketListShowsBiletGecikiyor() {
        SupplierHold s = unknownHoldOrder();
        s.setTicketingLateWarnedAt(NOW.plusSeconds(1800));
        when(holds.findByTicketingLateWarnedAtNotNullAndStatusInOrderByTicketingStartedAtAsc(any()))
                .thenReturn(List.of(s));
        DuffelFlightSupplier.LateTicket t = supplier.lateTickets().get(0);
        assertEquals("Bilet gecikiyor", t.label());
        assertEquals(s.getId(), t.holdId());
        assertEquals("ord_0000HOLD000000000001", t.duffelOrderId());
    }

    @Test
    void after24HoursThePaidHoldOrderIsCancelledAtDuffelRefundedAndFailed() {
        SupplierHold s = unknownHoldOrder();
        transport.on(HOLD_ORDER, 200, "order_hold_paid_no_docs.json")
                .on("POST /air/order_cancellations/", 200, "cancellation_confirm.json")
                .on("POST /air/order_cancellations", 201, "cancellation_quote.json");
        assertEquals(1, at(24 * 3600).resolveUnknownTickets());
        assertEquals(SupplierHold.Status.FAILED, s.getStatus());
        assertEquals(2, transport.count("POST /air/order_cancellations"));
        // the supplier ledger gets Duffel's refund_amount back (refund_to=balance), not the debit
        verify(ledger).credit(argThat(m -> m.idempotencyKey().equals("duffel-late-cancel-credit-" + s.getId())
                && m.amount().compareTo(new BigDecimal("77.40")) == 0 && m.currency().equals("USD")));
        // package-booking refunds the customer in full (service fee included) and mails "Biletiniz kesilemedi"
        verify(packageTicketing).report(eq(s.getId()), argThat(o -> o.status().equals("FAILED")));
    }

    @Test
    void notCancellableAfter24HoursGoesToReviewWithoutRefund() {
        SupplierHold s = unknownHoldOrder();
        transport.on(HOLD_ORDER, 200, "order_hold_paid_no_docs_no_cancel.json");
        assertEquals(0, at(24 * 3600).resolveUnknownTickets());
        assertEquals(SupplierHold.Status.TICKETING_REVIEW, s.getStatus());
        assertNotNull(s.getTicketingLateWarnedAt());
        assertEquals(0, transport.count("POST /air/order_cancellations"));
        verify(ledger, never()).credit(any());
        verify(packageTicketing, never()).report(any(), any());
        // callers (package-booking) keep the unknown outcome: the customer still reads "Biletiniz kesiliyor"
        assertEquals("TICKETING_UNKNOWN", supplier.getHold(s.getId()).status());
        assertEquals("TICKETING_UNKNOWN", supplier.issueTicket(s.getId()).status());
    }

    @Test
    void cancellationErrorAfter24HoursGoesToReview() {
        SupplierHold s = unknownHoldOrder();
        transport.on(HOLD_ORDER, 200, "order_hold_paid_no_docs.json")
                .on("POST /air/order_cancellations", 500, "error_500.json");
        at(24 * 3600).resolveUnknownTickets();
        assertEquals(SupplierHold.Status.TICKETING_REVIEW, s.getStatus());
        verify(packageTicketing, never()).report(any(), any());
    }

    @Test
    void adminCancelAtDuffelRunsTheSamePathAtOnce() {
        SupplierHold s = unknownHoldOrder();
        s.setStatus(SupplierHold.Status.TICKETING_REVIEW);
        transport.on(HOLD_ORDER, 200, "order_hold_paid_no_docs.json")
                .on("POST /air/order_cancellations/", 200, "cancellation_confirm.json")
                .on("POST /air/order_cancellations", 201, "cancellation_quote.json");
        FlightHold h = supplier.cancelAtDuffel(s.getId()); // 0 minutes after the first try: no waiting
        assertEquals("FAILED", h.status());
        verify(ledger).credit(argThat(m -> m.idempotencyKey().equals("duffel-late-cancel-credit-" + s.getId())));
        verify(packageTicketing).report(eq(s.getId()), argThat(o -> o.status().equals("FAILED")));
    }

    @Test
    void adminCancelAtDuffelRefusesAnUnpaidOrConfirmedHold() {
        SupplierHold s = unknownHoldOrder();
        transport.on(HOLD_ORDER, 200, "order_hold.json");
        assertEquals("CANCEL_NOT_AVAILABLE", assertThrows(ConflictException.class,
                () -> supplier.cancelAtDuffel(s.getId())).getCode());
        s.setStatus(SupplierHold.Status.CONFIRMED);
        assertEquals("CANCEL_NOT_AVAILABLE", assertThrows(ConflictException.class,
                () -> supplier.cancelAtDuffel(s.getId())).getCode());
        assertEquals(0, transport.count("POST /air/order_cancellations"));
    }

    @Test
    void unpaidHoldOrderIsPaidAgainAndConfirmed() {
        SupplierHold s = unknownHoldOrder();
        transport.on(HOLD_ORDER, 200, "order_hold.json").on(HOLD_ORDER, 200, "order_hold_paid.json")
                .on("POST /air/payments", 201, "payment.json");
        assertEquals(1, supplier.resolveUnknownTickets());
        assertEquals(SupplierHold.Status.CONFIRMED, s.getStatus());
        assertEquals(1, transport.count("POST /air/payments"));
        assertEquals(1, s.getTicketPayAttempts());
        verify(ledger, never()).credit(any());
    }

    @Test
    void unpaidHoldOrderFailsAtOnceAfterTwoPaymentRetries() {
        SupplierHold s = unknownHoldOrder();
        transport.on(HOLD_ORDER, 200, "order_hold.json")
                .on("POST /air/payments", 500, "error_500.json")
                .on("POST /air/order_cancellations/", 200, "cancellation_confirm.json")
                .on("POST /air/order_cancellations", 201, "cancellation_quote.json");
        assertEquals(0, supplier.resolveUnknownTickets()); // retry 1 failed
        assertEquals(SupplierHold.Status.TICKETING_UNKNOWN, s.getStatus());
        assertEquals(1, supplier.resolveUnknownTickets()); // retry 2 failed: FAILED in the same run, not after 30 minutes
        assertEquals(2, transport.count("POST /air/payments"));
        assertEquals(SupplierHold.Status.FAILED, s.getStatus());
        assertEquals("SUPPLIER_UNAVAILABLE", s.getTicketingFailureCode());
        assertEquals(2, transport.count("POST /air/order_cancellations")); // cancellation + confirm
        verify(ledger).credit(argThat(m -> m.idempotencyKey().equals("duffel-ticket-credit-" + s.getId())));
        verify(packageTicketing).report(eq(s.getId()), argThat(o -> o.status().equals("FAILED")));
        assertEquals(0, supplier.resolveUnknownTickets());
        assertEquals(2, transport.count("POST /air/payments"), "no third payment");
    }

    @Test
    void higherPriceOnRetryFailsTheHoldOrderWithFareChanged() {
        SupplierHold s = unknownHoldOrder();
        s.setSupplierAmount(new BigDecimal("39.00")); // Duffel now asks 40.00
        transport.on(HOLD_ORDER, 200, "order_hold.json")
                .on("POST /air/order_cancellations/", 200, "cancellation_confirm.json")
                .on("POST /air/order_cancellations", 201, "cancellation_quote.json");
        assertEquals(1, supplier.resolveUnknownTickets());
        assertEquals(SupplierHold.Status.FAILED, s.getStatus());
        assertEquals("FARE_CHANGED", s.getTicketingFailureCode());
        assertEquals(0, transport.count("POST /air/payments"));
    }

    @Test
    void failedSupplierCreditIsRetriedWithTheSameKeyUntilItWorks() {
        SupplierHold s = unknownHoldOrder();
        s.setTicketPayAttempts(DuffelFlightSupplier.MAX_PAY_RETRIES);
        transport.on(HOLD_ORDER, 200, "order_hold.json")
                .on("POST /air/order_cancellations/", 200, "cancellation_confirm.json")
                .on("POST /air/order_cancellations", 201, "cancellation_quote.json");
        doThrow(new RuntimeException("payment-service not in Eureka")).doThrow(new RuntimeException("still down"))
                .doNothing().when(ledger).credit(any());
        supplier.resolveUnknownTickets(); // FAILED; credit fails -> pending (and the pending loop tries again)
        assertEquals(SupplierHold.Status.FAILED, s.getStatus());
        assertTrue(s.isSupplierCreditPending());
        supplier.resolveUnknownTickets();
        assertFalse(s.isSupplierCreditPending());
        verify(ledger, times(3)).credit(argThat(m -> m.idempotencyKey().equals("duffel-ticket-credit-" + s.getId())));
        supplier.resolveUnknownTickets();
        verify(ledger, times(3)).credit(any());
    }

    // ---------- detached saves outside a transaction (fox verify103) ----------

    final Map<UUID, Long> dbVersion = new HashMap<>();

    /** saveAndFlush like JPA merge: a copy comes back with version + 1; a stale incoming version is a lock failure. */
    void mergeLikeSaves() {
        when(holds.saveAndFlush(any(SupplierHold.class))).thenAnswer(i -> {
            SupplierHold in = i.getArgument(0);
            Long current = dbVersion.get(in.getId());
            if (current != null && current != in.getVersion()) {
                throw new org.springframework.orm.ObjectOptimisticLockingFailureException(SupplierHold.class, in.getId());
            }
            SupplierHold copy = copyOf(in);
            long next = current == null ? 0 : current + 1;
            setVersion(copy, next);
            dbVersion.put(in.getId(), next);
            db.put(in.getId(), in);
            return copy;
        });
        for (SupplierHold h : db.values()) dbVersion.put(h.getId(), h.getVersion());
    }

    static SupplierHold copyOf(SupplierHold in) throws IllegalAccessException {
        SupplierHold c = new SupplierHold();
        for (java.lang.reflect.Field f : SupplierHold.class.getDeclaredFields()) {
            if (java.lang.reflect.Modifier.isStatic(f.getModifiers())) continue;
            f.setAccessible(true);
            f.set(c, f.get(in));
        }
        return c;
    }

    static void setVersion(SupplierHold h, long v) throws ReflectiveOperationException {
        java.lang.reflect.Field f = SupplierHold.class.getDeclaredField("version");
        f.setAccessible(true);
        f.setLong(h, v);
    }

    @Test
    void twoFailedPaymentRetriesFailOnceWithDetachedMergeSaves() {
        SupplierHold s = unknownHoldOrder();
        mergeLikeSaves();
        transport.on(HOLD_ORDER, 200, "order_hold.json")
                .on("POST /air/payments", 500, "error_500.json")
                .on("POST /air/order_cancellations/", 200, "cancellation_confirm.json")
                .on("POST /air/order_cancellations", 201, "cancellation_quote.json");
        supplier.resolveUnknownTickets();
        assertEquals(1, supplier.resolveUnknownTickets(), "no ObjectOptimisticLockingFailure on the second save");
        assertEquals(SupplierHold.Status.FAILED, s.getStatus());
        verify(ledger, times(1)).credit(any());
        verify(packageTicketing).report(eq(s.getId()), argThat(o -> o.status().equals("FAILED")));
        assertTrue(s.isTicketingNotified());
    }

    @Test
    void retryThenDocumentsConfirmsWithDetachedMergeSaves() {
        SupplierHold s = unknownHoldOrder();
        mergeLikeSaves();
        transport.on(HOLD_ORDER, 200, "order_hold.json").on(HOLD_ORDER, 200, "order_hold_paid.json")
                .on("POST /air/payments", 201, "payment.json");
        assertEquals(1, supplier.resolveUnknownTickets());
        assertEquals(SupplierHold.Status.CONFIRMED, s.getStatus());
        assertTrue(s.isTicketingNotified());
    }

    @Test
    void failedCreditKeepsThePendingFlagWithDetachedMergeSaves() {
        SupplierHold s = unknownHoldOrder();
        s.setTicketPayAttempts(DuffelFlightSupplier.MAX_PAY_RETRIES);
        mergeLikeSaves();
        transport.on(HOLD_ORDER, 200, "order_hold.json")
                .on("POST /air/order_cancellations/", 200, "cancellation_confirm.json")
                .on("POST /air/order_cancellations", 201, "cancellation_quote.json");
        doThrow(new RuntimeException("payment-service not in Eureka")).when(ledger).credit(any());
        supplier.resolveUnknownTickets();
        assertEquals(SupplierHold.Status.FAILED, s.getStatus());
        assertTrue(s.isSupplierCreditPending());
        assertTrue(db.get(s.getId()).isSupplierCreditPending(), "the pending flag reached the database");
        supplier.resolveUnknownTickets(); // retried, still failing, no lock failure
        assertTrue(s.isSupplierCreditPending());
    }

    @Test
    void cancelledUnpaidHoldOrderFailsInsteadOfWaitingForever() {
        SupplierHold s = unknownHoldOrder();
        s.setTicketPayAttempts(DuffelFlightSupplier.MAX_PAY_RETRIES);
        mergeLikeSaves();
        transport.on(HOLD_ORDER, 200, "order_hold_cancelled.json");
        assertEquals(1, supplier.resolveUnknownTickets());
        assertEquals(SupplierHold.Status.FAILED, s.getStatus());
        assertEquals("SUPPLIER_UNAVAILABLE", s.getTicketingFailureCode());
        assertEquals(0, transport.count("POST /air/order_cancellations"));
        verify(ledger).credit(argThat(m -> m.idempotencyKey().equals("duffel-ticket-credit-" + s.getId())));
        verify(packageTicketing).report(eq(s.getId()), argThat(o -> o.status().equals("FAILED")));
    }

    @Test
    void adminCancelAtDuffelSurvivesDetachedMergeSaves() {
        SupplierHold s = unknownHoldOrder();
        s.setStatus(SupplierHold.Status.TICKETING_REVIEW);
        mergeLikeSaves();
        transport.on(HOLD_ORDER, 200, "order_hold_paid_no_docs.json")
                .on("POST /air/order_cancellations/", 200, "cancellation_confirm.json")
                .on("POST /air/order_cancellations", 201, "cancellation_quote.json");
        assertEquals("FAILED", supplier.cancelAtDuffel(s.getId()).status());
        assertTrue(s.isTicketingNotified());
    }

    @Test
    void releaseOfLocalHoldCallsNothingAndIsIdempotent() {
        FlightHold h = instantHold();
        assertEquals("CANCELLED", supplier.cancel(h.holdId()).status());
        assertNull(db.get(h.holdId()).getPassportNumber());
        assertEquals("CANCELLED", supplier.cancel(h.holdId()).status());
        assertEquals(0, transport.count("POST /air/order_cancellations"));
    }

    @Test
    void releaseOfTicketedItemNeedsRefundQuote() {
        FlightHold h = instantHold();
        db.get(h.holdId()).setStatus(SupplierHold.Status.CONFIRMED);
        assertEquals("CANCEL_NOT_AVAILABLE", assertThrows(ConflictException.class, () -> supplier.cancel(h.holdId())).getCode());
    }

    // ---------- refund ----------

    @Test
    void refundIsProportionalAtTheSaleRateRoundedDown() {
        // 5227.20 x 77.40 / 102.40 = 3951.028125 -> 3951.02
        assertEquals(new BigDecimal("3951.02"), DuffelFlightSupplier.refundTry(new BigDecimal("5227.20"),
                new BigDecimal("77.40"), new BigDecimal("102.40"), "balance"));
        assertEquals(new BigDecimal("0.00"), DuffelFlightSupplier.refundTry(new BigDecimal("5227.20"),
                new BigDecimal("77.40"), new BigDecimal("102.40"), "airline_credits"));
    }

    FlightHold ticketed() {
        FlightHold h = instantHold();
        SupplierHold s = db.get(h.holdId());
        s.setStatus(SupplierHold.Status.CONFIRMED);
        s.setDuffelOrderId("ord_0000INSTANT0000000001");
        s.setSupplierPaidAmount(new BigDecimal("102.40"));
        return h;
    }

    @Test
    void quoteThenConfirmCreditsSupplierRefund() {
        FlightHold h = ticketed();
        transport.on("GET /air/orders/", 200, "order_instant.json")
                .on("POST /air/order_cancellations/ore_0000QUOTE000000000001/actions/confirm", 200, "cancellation_confirm.json")
                .on("POST /air/order_cancellations", 201, "cancellation_quote.json");
        RefundQuote q = supplier.refundQuote(h.holdId());
        assertEquals("ore_0000QUOTE000000000001", q.quoteId());
        assertEquals(new BigDecimal("3951.02"), q.customerRefundAmount());
        assertEquals(new BigDecimal("77.40"), q.supplierRecoverableAmount());
        assertEquals("balance", q.refundTo());

        RefundQuote done = supplier.confirmRefund(h.holdId(), q.quoteId());
        assertEquals(new BigDecimal("3951.02"), done.customerRefundAmount());
        assertEquals(SupplierHold.Status.CANCELLED, db.get(h.holdId()).getStatus());
        verify(ledger).credit(argThat(m -> m.idempotencyKey().equals("duffel-refund-credit-" + h.holdId())
                && m.amount().compareTo(new BigDecimal("77.40")) == 0));
    }

    @Test
    void replacedQuoteIsRefundQuoteExpired() {
        FlightHold h = ticketed();
        db.get(h.holdId()).setRefundQuoteId("ore_newer");
        ConflictException e = assertThrows(ConflictException.class, () -> supplier.confirmRefund(h.holdId(), "ore_old"));
        assertEquals("REFUND_QUOTE_EXPIRED", e.getCode());
        assertEquals(0, transport.count("POST /air/order_cancellations"));
    }

    @Test
    void expiredQuoteIsRefundQuoteExpired() {
        FlightHold h = ticketed();
        SupplierHold s = db.get(h.holdId());
        s.setRefundQuoteId("ore_1");
        s.setRefundQuoteExpiresAt(NOW.minusSeconds(1));
        assertEquals("REFUND_QUOTE_EXPIRED",
                assertThrows(ConflictException.class, () -> supplier.confirmRefund(h.holdId(), "ore_1")).getCode());
    }

    @Test
    void cancelMissingFromAvailableActions() {
        FlightHold h = ticketed();
        transport.on("GET /air/orders/", 200, "order_no_cancel.json");
        ConflictException e = assertThrows(ConflictException.class, () -> supplier.refundQuote(h.holdId()));
        assertEquals("CANCEL_NOT_AVAILABLE", e.getCode());
        assertEquals("Bu bilet çevrim içi iptal edilemiyor. Destek talebi açabilirsiniz.", e.getMessage());
    }
}
