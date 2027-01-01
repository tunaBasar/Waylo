package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.BusDtos;
import com.waylo.busservice.dto.BusDtos.ManifestRow;
import com.waylo.busservice.dto.BusDtos.TripManifest;
import com.waylo.busservice.exception.ResourceNotFoundException;
import com.waylo.busservice.repository.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Carrier trip manifest (BUS-COMPLIANCE-CONTRACT.md section 7): the only screen with full identity numbers. BUS_MANAGE
 * on the org, the trip must belong to it, and RLS keeps the queries to the company's own rows. Sold (CONFIRMED) and
 * CANCELLED tickets are listed; unpaid holds are not passengers yet.
 */
@Service
public class ManifestService {

    private static final Logger audit = LoggerFactory.getLogger("audit.identity");
    static final List<BookingStatus> LISTED = List.of(BookingStatus.CONFIRMED, BookingStatus.CANCELLED);

    private final AuthGateway auth;
    private final TripRepository trips;
    private final TripStopRepository stops;
    private final TerminalRepository terminals;
    private final BookingRepository bookings;
    private final TicketRepository tickets;

    public ManifestService(AuthGateway auth, TripRepository trips, TripStopRepository stops, TerminalRepository terminals,
                           BookingRepository bookings, TicketRepository tickets) {
        this.auth = auth;
        this.trips = trips;
        this.stops = stops;
        this.terminals = terminals;
        this.bookings = bookings;
        this.tickets = tickets;
    }

    @Transactional(readOnly = true)
    public TripManifest manifest(UUID userId, UUID orgId, UUID tripId) {
        auth.requireBusDesk(userId, orgId);
        // z1 01.01.2027 (BUSINESS-STAFF-CONTRACT: staff see no prices and no identity numbers): only the owner gets the
        // price and the full number; staff get the last 4 digits. Every owner read is logged, the number is never logged.
        boolean owner = auth.isBusManager(userId, orgId);
        Trip trip = trips.findById(tripId).filter(t -> t.organizationId.equals(orgId))
                .orElseThrow(() -> new ResourceNotFoundException("Trip not found: " + tripId));
        List<Booking> list = bookings.findByTripIdAndStatusIn(trip.id, LISTED).stream()
                .filter(b -> b.organizationId.equals(orgId)).toList();
        Map<UUID, Booking> byId = list.stream().collect(Collectors.toMap(b -> b.id, Function.identity()));
        List<TripStop> tripStops = stops.findByTripIdOrderBySeq(trip.id);
        Map<Integer, String> stopName = stopNames(tripStops);
        List<ManifestRow> rows = list.isEmpty() ? List.of() : tickets.findByBookingIdIn(byId.keySet()).stream()
                .filter(t -> LISTED.contains(t.status))
                .sorted(Comparator.comparingInt((Ticket t) -> t.seatNo).thenComparing(t -> t.status))
                .map(t -> {
                    Booking b = byId.get(t.bookingId);
                    return new ManifestRow(t.id, b.id, t.seatNo, t.passengerName, t.gender, t.identityType,
                            owner ? t.identityNumber : maskIdentity(t.identityNumber), t.nationality, t.disabled, b.contactPhone, b.contactEmail,
                            stopName.get(b.fromSeq), stopName.get(b.toSeq), owner ? t.price : null, t.status, b.createdAt,
                            age(t, tripStops, b.fromSeq), t.guardianName, t.guardianPhone, false);
                }).toList();
        if (owner && !rows.isEmpty()) {
            audit.info("manifest identity read userId={} orgId={} tripId={} tickets={}", userId, orgId, trip.id, rows.size());
        }
        // 3.3: seats the company sold itself are listed as "Firma satışı" (no identity, no price on Waylo's side)
        // s3-otobus-firmasi-3: a block with neither a passenger name nor a gender only closes the seat, it is no passenger
        List<com.waylo.busservice.domain.SeatBlock> active = tickets.findActiveBlocks(trip.id);
        List<Integer> closedSeats = active.stream().filter(k -> !soldBlock(k)).map(k -> k.seatNo).distinct().sorted().toList();
        List<ManifestRow> companyRows = active.stream()
                .filter(ManifestService::soldBlock)
                .map(k -> new ManifestRow(k.id, null, k.seatNo, k.passengerName, k.gender, null, null, null, false, null, null,
                        stopName.get(k.fromSeq), stopName.get(k.toSeq), null, BookingStatus.CONFIRMED, k.createdAt,
                        null, null, null, true)).toList();
        if (!companyRows.isEmpty()) {
            List<ManifestRow> all = new ArrayList<>(rows);
            all.addAll(companyRows);
            all.sort(Comparator.comparingInt(ManifestRow::seatNo));
            rows = all;
        }
        return new TripManifest(trip.id, trip.code, BusDtos.local(trip.departureAt), trip.status, rows, closedSeats);
    }

    /** A company sale carries a passenger name or a gender (DECISIONS-3112 3.2); a bare block is a closed seat. */
    static boolean soldBlock(com.waylo.busservice.domain.SeatBlock k) {
        return (k.passengerName != null && !k.passengerName.isBlank()) || k.gender != null;
    }

    /** "*******0146": the last 4 characters stay, null and short values are returned fully masked. */
    static String maskIdentity(String n) {
        if (n == null || n.isBlank()) return n;
        int keep = n.length() > 4 ? 4 : 0;
        return "*".repeat(n.length() - keep) + n.substring(n.length() - keep);
    }

    /** 3.1: age on the boarding day (Europe/Istanbul); null on old tickets without a birth date. */
    static Integer age(Ticket t, List<TripStop> tripStops, int fromSeq) {
        if (t.birthDate == null || fromSeq < 0 || fromSeq >= tripStops.size()) return null;
        java.time.LocalDate day = java.time.LocalDate.ofInstant(tripStops.get(fromSeq).departureAt,
                com.waylo.busservice.config.BusSettings.ZONE);
        return com.waylo.busservice.rules.GuardianRule.ageOn(t.birthDate, day);
    }

    private Map<Integer, String> stopNames(List<TripStop> ss) {
        Map<UUID, Terminal> byId = terminals.findAllById(ss.stream().map(s -> s.terminalId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(t -> t.id, Function.identity()));
        Map<Integer, String> out = new HashMap<>();
        for (TripStop s : ss) {
            Terminal t = byId.get(s.terminalId);
            if (t != null) out.put(s.seq, t.city + " - " + t.name);
        }
        return out;
    }
}
