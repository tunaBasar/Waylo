package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.BusDtos;
import com.waylo.busservice.dto.BusDtos.ManifestRow;
import com.waylo.busservice.dto.BusDtos.TripManifest;
import com.waylo.busservice.exception.ResourceNotFoundException;
import com.waylo.busservice.repository.*;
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
        auth.requireBusManager(userId, orgId);
        Trip trip = trips.findById(tripId).filter(t -> t.organizationId.equals(orgId))
                .orElseThrow(() -> new ResourceNotFoundException("Trip not found: " + tripId));
        List<Booking> list = bookings.findByTripIdAndStatusIn(trip.id, LISTED).stream()
                .filter(b -> b.organizationId.equals(orgId)).toList();
        Map<UUID, Booking> byId = list.stream().collect(Collectors.toMap(b -> b.id, Function.identity()));
        Map<Integer, String> stopName = stopNames(trip.id);
        List<ManifestRow> rows = list.isEmpty() ? List.of() : tickets.findByBookingIdIn(byId.keySet()).stream()
                .filter(t -> LISTED.contains(t.status))
                .sorted(Comparator.comparingInt((Ticket t) -> t.seatNo).thenComparing(t -> t.status))
                .map(t -> {
                    Booking b = byId.get(t.bookingId);
                    return new ManifestRow(t.id, b.id, t.seatNo, t.passengerName, t.gender, t.identityType,
                            t.identityNumber, t.nationality, t.disabled, b.contactPhone, b.contactEmail,
                            stopName.get(b.fromSeq), stopName.get(b.toSeq), t.price, t.status, b.createdAt);
                }).toList();
        return new TripManifest(trip.id, trip.code, BusDtos.local(trip.departureAt), trip.status, rows);
    }

    private Map<Integer, String> stopNames(UUID tripId) {
        List<TripStop> ss = stops.findByTripIdOrderBySeq(tripId);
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
