package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.exception.ConflictException;
import com.waylo.busservice.exception.ResourceNotFoundException;
import com.waylo.busservice.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * BUS-BOARDING-CONTRACT.md (D126): who really got on. Information only: nothing in money, refunds, earnings or loyalty
 * reads boarded_at. Only CONFIRMED tickets are passengers. A tick is open until 30 minutes after the departure of the
 * passenger's own boarding stop; the writes are single statements (TicketRepository.board/unboard).
 */
@Service
public class BoardingService {

    static final Duration GRACE = Duration.ofMinutes(30);
    static final Duration LIST_BEFORE = Duration.ofHours(6);
    static final Duration LIST_AHEAD = Duration.ofHours(36);

    /** V14: noShowAt ("Gelmedi") and companySale (a seat the company sold itself: ticketId is the block id, bookingId null). */
    public record BoardingRow(UUID ticketId, UUID bookingId, int seatNo, String passengerName, String boardingStop,
                              String alightingStop, LocalDateTime boardingAt, Instant boardedAt, boolean open,
                              Instant noShowAt, boolean companySale) { }

    /** V14: what the conductor sets on one row. */
    public enum State { BOARDED, NO_SHOW, NONE }

    public record BoardingList(UUID tripId, String code, LocalDateTime departureAt, TripStatus tripStatus,
                               int passengers, int boarded, List<BoardingRow> rows, List<Integer> closedSeats) { }

    public record BoardingTrip(UUID tripId, String code, LocalDateTime departureAt, String route, int passengers, int boarded) { }

    public record ArrivedResult(UUID bookingId, UUID tripId, int passengers, int boarded) { }

    private final AuthGateway auth;
    private final TripRepository trips;
    private final TripStopRepository stops;
    private final TerminalRepository terminals;
    private final BookingRepository bookings;
    private final TicketRepository tickets;
    private final Clock clock;

    public BoardingService(AuthGateway auth, TripRepository trips, TripStopRepository stops, TerminalRepository terminals,
                           BookingRepository bookings, TicketRepository tickets, Clock clock) {
        this.auth = auth;
        this.trips = trips;
        this.stops = stops;
        this.terminals = terminals;
        this.bookings = bookings;
        this.tickets = tickets;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<BoardingTrip> trips(UUID userId, UUID orgId) {
        auth.requireBoarding(userId, orgId);
        Instant now = clock.instant();
        // the window in the database, then stops, terminals, bookings and tickets of all listed trips in one query each
        List<Trip> list = trips.findByOrganizationIdAndStatusAndDepartureAtBetweenOrderByDepartureAt(orgId, TripStatus.PUBLISHED,
                now.minus(LIST_BEFORE), now.plus(LIST_AHEAD));
        if (list.isEmpty()) return List.of();
        Set<UUID> tripIds = list.stream().map(t -> t.id).collect(Collectors.toSet());
        Map<UUID, List<TripStop>> stopsByTrip = stops.findByTripIdInOrderBySeq(tripIds).stream()
                .collect(Collectors.groupingBy(s -> s.tripId));
        Map<UUID, String> cityById = terminals.findAllById(stopsByTrip.values().stream().flatMap(List::stream)
                .map(s -> s.terminalId).collect(Collectors.toSet())).stream().collect(Collectors.toMap(t -> t.id, t -> t.city));
        Map<UUID, UUID> tripOfBooking = bookings.findByTripIdInAndStatusIn(tripIds, List.of(BookingStatus.CONFIRMED)).stream()
                .filter(b -> b.organizationId.equals(orgId)).collect(Collectors.toMap(b -> b.id, b -> b.tripId));
        Map<UUID, int[]> counts = new HashMap<>();
        if (!tripOfBooking.isEmpty()) {
            for (Ticket k : tickets.findByBookingIdIn(tripOfBooking.keySet())) {
                if (k.status != BookingStatus.CONFIRMED) continue;
                int[] c = counts.computeIfAbsent(tripOfBooking.get(k.bookingId), x -> new int[2]);
                c[0]++;
                if (k.boardedAt != null) c[1]++;
            }
        }
        // V14: seats the company sold itself are passengers too; closed seats without a name are not (s3-otobus-firmasi-3)
        for (SeatBlock k : tickets.findActiveBlocksForTrips(tripIds)) {
            if (!k.hasPassenger()) continue;
            int[] c = counts.computeIfAbsent(k.tripId, x -> new int[2]);
            c[0]++;
            if (k.boardedAt != null) c[1]++;
        }
        List<BoardingTrip> out = new ArrayList<>();
        for (Trip t : list) {
            List<TripStop> ss = stopsByTrip.getOrDefault(t.id, List.of());
            String route = ss.isEmpty() ? "" : cityById.getOrDefault(ss.get(0).terminalId, "") + " - "
                    + cityById.getOrDefault(ss.get(ss.size() - 1).terminalId, "");
            int[] c = counts.getOrDefault(t.id, new int[2]);
            out.add(new BoardingTrip(t.id, t.code, com.waylo.busservice.dto.BusDtos.local(t.departureAt), route, c[0], c[1]));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public BoardingList list(UUID userId, UUID orgId, UUID tripId) {
        auth.requireBoarding(userId, orgId);
        return build(own(orgId, tripId));
    }

    /** One passenger: boarded true ticks (kept when already ticked), false takes the tick back. */
    @Transactional
    public BoardingRow setTicket(UUID userId, UUID orgId, UUID ticketId, boolean boarded) {
        return setTicket(userId, orgId, ticketId, boarded ? State.BOARDED : State.NONE);
    }

    @Transactional
    public BoardingRow setTicket(UUID userId, UUID orgId, UUID ticketId, State state) {
        auth.requireBoarding(userId, orgId);
        Ticket t = tickets.findById(ticketId).filter(k -> k.status == BookingStatus.CONFIRMED)
                .orElseThrow(() -> new ResourceNotFoundException("Ticket not found: " + ticketId));
        Booking b = ownBooking(orgId, t.bookingId);
        Trip trip = own(orgId, b.tripId);
        List<TripStop> ss = stops.findByTripIdOrderBySeq(trip.id);
        if (!open(ss, b.fromSeq, clock.instant())) throw closed();
        write(t.id, userId, state);
        return row(tickets.findById(t.id).orElseThrow(), b, ss, stopNames(ss, true));
    }

    /** "Hepsi bindi" (or all back): every sold ticket of one booking. */
    @Transactional
    public List<BoardingRow> setBooking(UUID userId, UUID orgId, UUID bookingId, boolean boarded) {
        auth.requireBoarding(userId, orgId);
        Booking b = ownBooking(orgId, bookingId);
        Trip trip = own(orgId, b.tripId);
        List<TripStop> ss = stops.findByTripIdOrderBySeq(trip.id);
        if (!open(ss, b.fromSeq, clock.instant())) throw closed();
        List<Ticket> mine = tickets.findByBookingId(b.id).stream().filter(k -> k.status == BookingStatus.CONFIRMED).toList();
        for (Ticket t : mine) write(t.id, userId, boarded ? State.BOARDED : State.NONE);
        Map<Integer, String> names = stopNames(ss, true);
        return tickets.findByBookingId(b.id).stream().filter(k -> k.status == BookingStatus.CONFIRMED)
                .sorted(Comparator.comparingInt(k -> k.seatNo)).map(k -> row(k, b, ss, names)).toList();
    }

    /**
     * Internal, after a BUS voucher redeem in package-booking (contract 2): one passenger is ticked, several are left to
     * the conductor. Outside the boarding window nothing is written.
     */
    @Transactional
    public ArrivedResult arrived(UUID bookingId, UUID userId) {
        Booking b = bookings.findById(bookingId).orElseThrow(() -> new ResourceNotFoundException("Booking not found: " + bookingId));
        List<Ticket> mine = tickets.findByBookingId(b.id).stream().filter(k -> k.status == BookingStatus.CONFIRMED).toList();
        if (mine.size() == 1 && userId != null && open(stops.findByTripIdOrderBySeq(b.tripId), b.fromSeq, clock.instant())) {
            tickets.board(mine.get(0).id, userId, clock.instant());
        }
        int boarded = (int) tickets.findByBookingId(b.id).stream()
                .filter(k -> k.status == BookingStatus.CONFIRMED && k.boardedAt != null).count();
        return new ArrivedResult(b.id, b.tripId, mine.size(), boarded);
    }

    /** V14: a seat the company sold itself ("Firma satışı"), same window and states as a ticket. */
    @Transactional
    public BoardingRow setBlock(UUID userId, UUID orgId, UUID blockId, State state) {
        auth.requireBoarding(userId, orgId);
        SeatBlock k = tickets.findActiveBlock(blockId).filter(x -> x.organizationId.equals(orgId))
                .orElseThrow(() -> new ResourceNotFoundException("Seat block not found: " + blockId));
        Trip trip = own(orgId, k.tripId);
        List<TripStop> ss = stops.findByTripIdOrderBySeq(trip.id);
        if (!open(ss, k.fromSeq, clock.instant())) throw closed();
        Instant now = clock.instant();
        switch (state) {
            case BOARDED -> tickets.boardBlock(k.id, userId, now);
            case NO_SHOW -> tickets.noShowBlock(k.id, userId, now);
            case NONE -> tickets.clearBlock(k.id);
        }
        return blockRow(tickets.findActiveBlock(k.id).orElseThrow(), ss, stopNames(ss, true));
    }

    // ---- helpers

    private void write(UUID ticketId, UUID userId, State state) {
        switch (state) {
            case BOARDED -> tickets.board(ticketId, userId, clock.instant());
            case NO_SHOW -> tickets.noShow(ticketId, userId, clock.instant());
            case NONE -> tickets.unboard(ticketId);
        }
    }

    private BoardingRow blockRow(SeatBlock k, List<TripStop> ss, Map<Integer, String> names) {
        Instant at = boardingAt(ss, k.fromSeq);
        return new BoardingRow(k.id, null, k.seatNo, k.passengerName, names.get(k.fromSeq), names.get(k.toSeq),
                at == null ? null : com.waylo.busservice.dto.BusDtos.local(at), k.boardedAt, open(ss, k.fromSeq, clock.instant()),
                k.noShowAt, true);
    }

    private BoardingList build(Trip trip) {
        List<TripStop> ss = stops.findByTripIdOrderBySeq(trip.id);
        Map<Integer, String> names = stopNames(ss, true);
        Map<UUID, Booking> byId = bookings.findByTripIdAndStatusIn(trip.id, List.of(BookingStatus.CONFIRMED)).stream()
                .filter(b -> b.organizationId.equals(trip.organizationId))
                .collect(Collectors.toMap(b -> b.id, Function.identity()));
        List<BoardingRow> rows = byId.isEmpty() ? List.of() : tickets.findByBookingIdIn(byId.keySet()).stream()
                .filter(t -> t.status == BookingStatus.CONFIRMED)
                .sorted(Comparator.comparingInt(t -> t.seatNo))
                .map(t -> row(t, byId.get(t.bookingId), ss, names)).toList();
        List<SeatBlock> active = tickets.findActiveBlocks(trip.id);
        List<Integer> closedSeats = active.stream().filter(k -> !k.hasPassenger()).map(k -> k.seatNo).distinct().sorted().toList();
        List<BoardingRow> blocks = active.stream().filter(SeatBlock::hasPassenger).map(k -> blockRow(k, ss, names)).toList();
        if (!blocks.isEmpty()) {
            List<BoardingRow> all = new ArrayList<>(rows);
            all.addAll(blocks);
            all.sort(Comparator.comparingInt(BoardingRow::seatNo));
            rows = all;
        }
        int boarded = (int) rows.stream().filter(r -> r.boardedAt() != null).count();
        return new BoardingList(trip.id, trip.code, com.waylo.busservice.dto.BusDtos.local(trip.departureAt), trip.status,
                rows.size(), boarded, rows, closedSeats);
    }

    private BoardingRow row(Ticket t, Booking b, List<TripStop> ss, Map<Integer, String> names) {
        Instant at = boardingAt(ss, b.fromSeq);
        return new BoardingRow(t.id, b.id, t.seatNo, t.passengerName, names.get(b.fromSeq), names.get(b.toSeq),
                at == null ? null : com.waylo.busservice.dto.BusDtos.local(at), t.boardedAt, open(ss, b.fromSeq, clock.instant()),
                t.noShowAt, false);
    }

    static Instant boardingAt(List<TripStop> ss, int fromSeq) {
        return ss.stream().filter(s -> s.seq == fromSeq).map(s -> s.departureAt).filter(Objects::nonNull).findFirst().orElse(null);
    }

    /** Open until 30 minutes after the departure of the passenger's boarding stop (no time known: open). */
    static boolean open(List<TripStop> ss, int fromSeq, Instant now) {
        Instant at = boardingAt(ss, fromSeq);
        return at == null || now.isBefore(at.plus(GRACE));
    }

    private Trip own(UUID orgId, UUID tripId) {
        return trips.findById(tripId).filter(t -> t.organizationId.equals(orgId))
                .orElseThrow(() -> new ResourceNotFoundException("Trip not found: " + tripId));
    }

    private Booking ownBooking(UUID orgId, UUID bookingId) {
        return bookings.findById(bookingId).filter(b -> b.organizationId.equals(orgId) && b.status == BookingStatus.CONFIRMED)
                .orElseThrow(() -> new ResourceNotFoundException("Booking not found: " + bookingId));
    }

    private static ConflictException closed() {
        return new ConflictException("BOARDING_CLOSED", "Boarding of this passenger is closed");
    }

    private Map<Integer, String> stopNames(List<TripStop> ss, boolean withTerminal) {
        Map<UUID, Terminal> byId = terminals.findAllById(ss.stream().map(s -> s.terminalId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(t -> t.id, Function.identity()));
        Map<Integer, String> out = new HashMap<>();
        for (TripStop s : ss) {
            Terminal t = byId.get(s.terminalId);
            if (t != null) out.put(s.seq, withTerminal ? t.city + " - " + t.name : t.city);
        }
        return out;
    }
}
