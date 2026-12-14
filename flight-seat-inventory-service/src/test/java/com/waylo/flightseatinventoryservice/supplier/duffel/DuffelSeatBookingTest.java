package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.client.PackageTicketingClient;
import com.waylo.flightseatinventoryservice.client.SupplierLedgerClient;
import com.waylo.flightseatinventoryservice.domain.SupplierHold;
import com.waylo.flightseatinventoryservice.exception.ConflictException;
import com.waylo.flightseatinventoryservice.repository.SupplierHoldRepository;
import com.waylo.flightseatinventoryservice.supplier.SupplierDtos.*;
import com.waylo.flightseatinventoryservice.supplier.fx.TcmbFxService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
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
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.*;

/** Duffel seats: seat map cache, hold with seats, ticketing with services and the refused-seat retry (SEAT-MAP-CONTRACT.md 6). */
class DuffelSeatBookingTest {

    static final Instant NOW = Instant.parse("2026-12-20T09:00:00Z");
    static final UUID ORDER = UUID.randomUUID();
    static final String OFFER = "off_0000SEATS000000000001";
    static final TcmbFxService.Rate USD = new TcmbFxService.Rate("USD", new BigDecimal("51.046800"), LocalDate.of(2026, 12, 8));

    FakeDuffelTransport transport = new FakeDuffelTransport();
    DuffelClient client = new DuffelClient(transport, 8000);
    TcmbFxService fx = mock(TcmbFxService.class);
    DuffelOfferCodec codec = new DuffelOfferCodec("test-secret");
    SupplierHoldRepository holds = mock(SupplierHoldRepository.class);
    SupplierLedgerClient ledger = mock(SupplierLedgerClient.class);
    PackageTicketingClient packageTicketing = mock(PackageTicketingClient.class);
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

    String offerId() {
        return codec.encode(new DuffelOfferCodec.Token(OFFER, new BigDecimal("5227.20"), "USD",
                new BigDecimal("102.40"), USD.rate(), USD.date(), NOW.plusSeconds(300)));
    }

    HoldCommand cmd(String key, List<SeatChoice> seats) {
        return new HoldCommand(offerId(), null, "Çağlar", "Öztürk", UUID.randomUUID(), key, ORDER.toString(), null, null,
                null, "MALE", LocalDate.of(1990, 1, 2), "caglar@example.com", "+905321234567", "U1234567", "TR",
                LocalDate.of(2030, 1, 1), seats);
    }

    FlightHold holdWithSeat(String designator) {
        transport.on("GET /air/offers/" + OFFER, 200, "offer_seats.json")
                .on("GET /air/seat_maps?offer_id=" + OFFER, 200, "seat_maps.json");
        return supplier.hold(cmd("key-seat", List.of(new SeatChoice(0, designator))));
    }

    String orderBody() {
        return transport.calls.stream().filter(c -> c.method().equals("POST") && c.path().equals("/air/orders"))
                .reduce((a, b) -> b).orElseThrow().body();
    }

    // ---------- seat map ----------

    @Test
    void seatMapIsCachedForSixtySeconds() {
        transport.on("GET /air/offers/" + OFFER, 200, "offer_seats.json")
                .on("GET /air/seat_maps?offer_id=" + OFFER, 200, "seat_maps.json");
        SeatMap first = supplier.seatMap(offerId());
        SeatMap second = supplier.seatMap(offerId());
        assertEquals(2, first.segments().size());
        assertEquals(first.segments(), second.segments());
        assertEquals(1, transport.count("GET /air/seat_maps"));
    }

    @Test
    void duffelErrorGivesEmptySeatMap() {
        transport.on("GET /air/offers/" + OFFER, 200, "offer_seats.json")
                .on("GET /air/seat_maps?offer_id=" + OFFER, 400, "error_validation.json");
        assertTrue(supplier.seatMap(offerId()).segments().isEmpty());
    }

    // ---------- hold ----------

    @Test
    void holdWithPaidSeatAddsItsPriceAndTakesNoHoldOrder() {
        FlightHold h = holdWithSeat("12A");
        assertEquals("HELD", h.status());
        assertEquals(new BigDecimal("6503.37"), h.totalAmount()); // 5227.20 fare + 1276.17 seat
        assertEquals(new BigDecimal("127.40"), h.supplierAmount()); // 102.40 offer + 25.00 service
        assertEquals(new BigDecimal("1276.17"), h.seatsAmount());
        assertEquals("12A", h.seatNumber());
        assertEquals(1, h.seats().size());
        assertEquals("ZZ1234", h.seats().get(0).flightNumber());
        assertEquals(new BigDecimal("1276.17"), h.seats().get(0).price());
        // the offer allows a hold order, but Duffel takes no services on hold orders: the hold stays local
        assertEquals(0, transport.count("POST /air/orders"));
        assertNull(db.get(h.holdId()).getDuffelOrderId());
    }

    @Test
    void twoSegmentsJoinDesignators() {
        transport.on("GET /air/offers/" + OFFER, 200, "offer_seats.json")
                .on("GET /air/seat_maps?offer_id=" + OFFER, 200, "seat_maps.json");
        FlightHold h = supplier.hold(cmd("key-two", List.of(new SeatChoice(1, "3C"), new SeatChoice(0, "12B"))));
        assertEquals("12B · 3C", h.seatNumber());
        assertEquals(new BigDecimal("5737.67"), h.totalAmount()); // 5227.20 + 0.00 + 510.47
    }

    @Test
    void takenOrForeignSeatIsSeatUnavailable() {
        transport.on("GET /air/offers/" + OFFER, 200, "offer_seats.json")
                .on("GET /air/seat_maps?offer_id=" + OFFER, 200, "seat_maps.json");
        for (String d : List.of("12C", "12D", "99Z")) {
            ConflictException e = assertThrows(ConflictException.class,
                    () -> supplier.hold(cmd("key-" + d, List.of(new SeatChoice(0, d)))));
            assertEquals("SEAT_UNAVAILABLE", e.getCode());
            assertEquals("Seçtiğiniz koltuk artık boş değil. Lütfen başka bir koltuk seçin.", e.getMessage());
        }
        assertTrue(db.isEmpty());
    }

    @Test
    void holdReadsTheSeatMapFreshNotTheCache() {
        transport.on("GET /air/offers/" + OFFER, 200, "offer_seats.json")
                .on("GET /air/seat_maps?offer_id=" + OFFER, 200, "seat_maps.json");
        supplier.seatMap(offerId());
        supplier.hold(cmd("key-fresh", List.of(new SeatChoice(0, "12A"))));
        assertEquals(2, transport.count("GET /air/seat_maps"));
    }

    // ---------- ticketing ----------

    @Test
    void ticketSendsServicesAndPaysFarePlusSeats() {
        FlightHold h = holdWithSeat("12A");
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json")
                .on("POST /air/orders", 201, "order_instant_seats.json");
        FlightHold t = supplier.issueTicket(h.holdId());
        assertEquals("CONFIRMED", t.status());
        String body = orderBody();
        assertTrue(body.contains("\"services\":[{\"id\":\"ase_0000SEATS12A0000000001\",\"quantity\":1}]"), body);
        assertTrue(body.contains("\"amount\":\"127.40\""), body);
        assertNotEquals(Boolean.TRUE, t.seatsRefused());
        assertNull(t.seatsRefundAmount());
        verify(ledger).payout(argThat(m -> m.amount().compareTo(new BigDecimal("127.40")) == 0));
        verify(ledger, never()).credit(any());
    }

    @Test
    void refusedSeatIsRetriedOnceWithoutServicesAndCredited() {
        FlightHold h = holdWithSeat("12A");
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json")
                .on("POST /air/orders", 422, "error_seat_service.json")
                .on("POST /air/orders", 201, "order_instant_no_seats.json");
        FlightHold t = supplier.issueTicket(h.holdId());
        assertEquals("CONFIRMED", t.status());
        assertEquals(2, transport.count("POST /air/orders"));
        String retry = orderBody();
        assertFalse(retry.contains("\"services\""), retry);
        assertTrue(retry.contains("\"amount\":\"102.40\""), retry);
        assertEquals(Boolean.TRUE, t.seatsRefused());
        assertEquals(new BigDecimal("1276.17"), t.seatsRefundAmount());
        assertTrue(t.seats().get(0).refused());
        verify(ledger).credit(argThat(m -> m.idempotencyKey().equals("duffel-seat-credit-" + h.holdId())
                && m.amount().compareTo(new BigDecimal("25.00")) == 0));
        assertEquals(new BigDecimal("1276.17"), DuffelFlightSupplier.refusedSeatsTry(db.get(h.holdId())));
    }

    @Test
    void orderWithoutTheSeatServiceMarksTheSeatRefused() {
        FlightHold h = holdWithSeat("12A");
        transport.on("GET /air/orders?offer_id=", 200, "order_list_empty.json")
                .on("POST /air/orders", 201, "order_instant_no_seats.json");
        FlightHold t = supplier.issueTicket(h.holdId());
        assertEquals(1, transport.count("POST /air/orders"));
        assertEquals(Boolean.TRUE, t.seatsRefused());
        assertEquals(new BigDecimal("1276.17"), t.seatsRefundAmount());
        verify(ledger).credit(argThat(m -> m.idempotencyKey().equals("duffel-seat-credit-" + h.holdId())));
    }

    @Test
    void otherOrderErrorsAreNotSeatRefusals() {
        assertFalse(DuffelFlightSupplier.seatRefusal(new DuffelApiException(422, "invalid_state_error", "offer_no_longer_available", "gone", null)));
        assertFalse(DuffelFlightSupplier.seatRefusal(new DuffelApiException(422, "validation_error", "price_changed", "p", null)));
        assertFalse(DuffelFlightSupplier.seatRefusal(new DuffelApiException(500, "api_error", "internal", "x", null)));
        assertTrue(DuffelFlightSupplier.seatRefusal(new DuffelApiException(422, "validation_error", "invalid_service", "s", null)));
    }
}
