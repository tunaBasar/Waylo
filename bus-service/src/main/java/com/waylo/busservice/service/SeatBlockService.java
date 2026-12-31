package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.BusDtos;
import com.waylo.busservice.dto.SeatPlanDtos.*;
import com.waylo.busservice.exception.BusinessRuleException;
import com.waylo.busservice.exception.ConflictException;
import com.waylo.busservice.exception.ResourceNotFoundException;
import com.waylo.busservice.repository.*;
import com.waylo.busservice.rules.SeatBlockRules;
import com.waylo.busservice.rules.SeatRules;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * DECISIONS-3112 3.2 and 3.3: seats the company sold itself. A block takes the trip row lock exactly like a customer
 * hold (TripRepository.lockById, HoldService), so of two parallel attempts on one seat exactly one wins. Waylo tickets
 * cannot be touched here: a block never changes a ticket, it only takes free seats.
 */
@Service
public class SeatBlockService {

    private final AuthGateway auth;
    private final Clock clock;
    private final TripRepository trips;
    private final TripStopRepository stops;
    private final TerminalRepository terminals;
    private final BusRepository buses;
    private final TicketRepository tickets;
    private final SeatBlockRepository blocks;

    public SeatBlockService(AuthGateway auth, Clock clock, TripRepository trips, TripStopRepository stops,
                            TerminalRepository terminals, BusRepository buses, TicketRepository tickets,
                            SeatBlockRepository blocks) {
        this.auth = auth;
        this.clock = clock;
        this.trips = trips;
        this.stops = stops;
        this.terminals = terminals;
        this.buses = buses;
        this.tickets = tickets;
        this.blocks = blocks;
    }

    /** The seat plan for one segment; fromSeq/toSeq null = the whole route. */
    @Transactional(readOnly = true)
    public SeatPlan plan(UUID userId, UUID orgId, UUID tripId, Integer fromSeq, Integer toSeq) {
        auth.requireBusManager(userId, orgId);
        Trip trip = ownTrip(orgId, tripId, false);
        List<TripStop> ss = stops.findByTripIdOrderBySeq(trip.id);
        int from = fromSeq == null ? 0 : fromSeq;
        int to = toSeq == null ? ss.size() - 1 : toSeq;
        checkSegment(from, to, ss.size());
        Bus bus = buses.findById(trip.busId).orElseThrow(() -> new ResourceNotFoundException("Bus not found: " + trip.busId));
        List<Ticket> ts = tickets.findBlocking(trip.id, clock.instant());
        List<SeatBlock> active = blocks.findByTripIdAndReleasedAtIsNullOrderBySeatNo(trip.id);
        Map<Integer, SeatPlanSeat> seats = new TreeMap<>();
        Set<Integer> occupied = new HashSet<>();
        for (int n = 1; n <= bus.seatCount; n++) seats.put(n, new SeatPlanSeat(n, SeatPlanState.FREE, null, null, false));
        for (Ticket t : ts) {
            if (!SeatRules.overlaps(from, to, t.fromSeq, t.toSeq) || !seats.containsKey(t.seatNo)) continue;
            SeatPlanState st = t.status == BookingStatus.CONFIRMED ? SeatPlanState.WAYLO_SOLD : SeatPlanState.HELD;
            SeatPlanSeat cur = seats.get(t.seatNo);
            if (cur.state() != SeatPlanState.WAYLO_SOLD) seats.put(t.seatNo, new SeatPlanSeat(t.seatNo, st, t.gender, null, false));
            occupied.add(t.seatNo);
        }
        for (SeatBlock b : active) {
            if (!SeatRules.overlaps(from, to, b.fromSeq, b.toSeq) || !seats.containsKey(b.seatNo)) continue;
            seats.put(b.seatNo, new SeatPlanSeat(b.seatNo, SeatPlanState.COMPANY_SOLD, b.gender, b.id, false));
            occupied.add(b.seatNo);
        }
        List<SeatPlanSeat> out = seats.values().stream().map(s -> new SeatPlanSeat(s.seatNo(), s.state(), s.gender(),
                s.blockId(), SeatBlockRules.genderRequired(bus.layout, s.seatNo(), occupied, Set.of()))).toList();
        Map<UUID, Terminal> tm = terminals.findAllById(ss.stream().map(s -> s.terminalId).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(t -> t.id, Function.identity()));
        List<SeatPlanStop> stopViews = ss.stream().map(s -> {
            Terminal t = tm.get(s.terminalId);
            return new SeatPlanStop(s.seq, t == null ? null : t.city, t == null ? null : t.name,
                    s.departureAt == null ? null : BusDtos.local(s.departureAt));
        }).toList();
        List<SeatBlockResponse> blockViews = active.stream()
                .filter(b -> SeatRules.overlaps(from, to, b.fromSeq, b.toSeq)).map(SeatBlockResponse::of).toList();
        return new SeatPlan(trip.id, trip.code, trip.status, BusDtos.local(trip.departureAt), bus.layout, bus.rowCount,
                from, to, stopViews, out, blockViews);
    }

    /**
     * "Satıldı olarak işaretle": blocks free seats on the segment under the trip lock. 409 SEAT_TAKEN when a ticket, a live
     * hold or another block holds a seat; 422 SEAT_BLOCK_GENDER_REQUIRED when a free neighbour needs the gender.
     */
    @Transactional
    public List<SeatBlockResponse> block(UUID userId, UUID orgId, UUID tripId, SeatBlockRequest req) {
        auth.requireBusManager(userId, orgId);
        Trip trip = ownTrip(orgId, tripId, true);
        List<TripStop> ss = stops.findByTripIdOrderBySeq(trip.id);
        checkSegment(req.fromSeq(), req.toSeq(), ss.size());
        Instant now = clock.instant();
        if (!ss.get(req.fromSeq()).departureAt.isAfter(now)) {
            throw new BusinessRuleException("TRIP_DEPARTED", "The bus has left this stop");
        }
        Bus bus = buses.findById(trip.busId).orElseThrow(() -> new ResourceNotFoundException("Bus not found: " + trip.busId));
        Set<Integer> requested = new LinkedHashSet<>();
        for (SeatBlockItem s : req.seats()) {
            if (s.seatNo() < 1 || s.seatNo() > bus.seatCount) {
                throw new BusinessRuleException("INVALID_SEAT", "Seat " + s.seatNo() + " does not exist on this bus");
            }
            if (!requested.add(s.seatNo())) {
                throw new BusinessRuleException("DUPLICATE_SEAT", "Seat " + s.seatNo() + " was requested twice");
            }
        }
        List<Ticket> occupying = new ArrayList<>(tickets.findBlocking(trip.id, now));
        occupying.addAll(SeatBlock.asTickets(blocks.findByTripIdAndReleasedAtIsNullOrderBySeatNo(trip.id)));
        Set<Integer> occupied = SeatRules.occupied(req.fromSeq(), req.toSeq(), occupying).keySet();
        for (Integer seat : requested) {
            if (occupied.contains(seat)) throw new ConflictException("SEAT_TAKEN", "Seat " + seat + " is no longer available");
        }
        for (SeatBlockItem s : req.seats()) {
            if (s.gender() == null && SeatBlockRules.genderRequired(bus.layout, s.seatNo(), occupied, requested)) {
                throw new BusinessRuleException("SEAT_BLOCK_GENDER_REQUIRED",
                        "Seat " + s.seatNo() + ": the seat next to it is free, the gender is required");
            }
        }
        String name = blank(req.name());
        String note = blank(req.note());
        List<SeatBlock> created = new ArrayList<>();
        for (SeatBlockItem s : req.seats()) {
            SeatBlock b = new SeatBlock();
            b.id = UUID.randomUUID();
            b.organizationId = orgId;
            b.tripId = trip.id;
            b.seatNo = s.seatNo();
            b.fromSeq = req.fromSeq();
            b.toSeq = req.toSeq();
            b.gender = s.gender();
            b.passengerName = name;
            b.note = note;
            b.createdBy = userId;
            created.add(b);
        }
        blocks.saveAllAndFlush(created);
        return created.stream().map(SeatBlockResponse::of).toList();
    }

    /** "Geri al": releases one block of the company; the seat is free again for customers. Idempotent. */
    @Transactional
    public SeatBlockResponse release(UUID userId, UUID orgId, UUID tripId, UUID blockId) {
        auth.requireBusManager(userId, orgId);
        Trip trip = ownTrip(orgId, tripId, true);
        SeatBlock b = blocks.findById(blockId).filter(x -> x.tripId.equals(trip.id) && x.organizationId.equals(orgId))
                .orElseThrow(() -> new ResourceNotFoundException("Seat block not found: " + blockId));
        if (b.releasedAt == null) {
            b.releasedAt = clock.instant();
            b.releasedBy = userId;
            blocks.save(b);
        }
        return SeatBlockResponse.of(b);
    }

    private Trip ownTrip(UUID orgId, UUID tripId, boolean lock) {
        Optional<Trip> t = lock ? trips.lockById(tripId) : trips.findById(tripId);
        Trip trip = t.filter(x -> x.organizationId.equals(orgId))
                .orElseThrow(() -> new ResourceNotFoundException("Trip not found: " + tripId));
        if (lock && trip.status != TripStatus.PUBLISHED) {
            throw new BusinessRuleException("TRIP_NOT_AVAILABLE", "Trip is not available");
        }
        return trip;
    }

    private static void checkSegment(int from, int to, int stopCount) {
        if (from < 0 || from >= to || to >= stopCount) {
            throw new BusinessRuleException("INVALID_SEGMENT", "Segment is outside the route of the trip");
        }
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
