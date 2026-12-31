package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.client.OrderClient;
import com.waylo.busservice.client.OrgInfo;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.BusDtos;
import com.waylo.busservice.dto.BusDtos.TripResponse;
import com.waylo.busservice.exception.BusinessRuleException;
import com.waylo.busservice.exception.ResourceNotFoundException;
import com.waylo.busservice.repository.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * BUS-COMPLIANCE-CONTRACT.md section 5.4: a company may cancel a trip that has sold tickets when it gives a reason. Every
 * ticket is cancelled at once (seat free, manifest shows it) and every paid order gets a full money refund and the
 * message "{firma} {tarih} {saat} seferini iptal etti, ödemeniz iade edildi." through package-booking-service.
 * A refund call that fails rolls the trip back, so the partner can retry (both sides are idempotent).
 */
@Service
public class TripCancellationService {

    private static final Logger log = LoggerFactory.getLogger(TripCancellationService.class);
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd.MM.yyyy");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");

    private final AuthGateway auth;
    private final BusService busService;
    private final TripRepository trips;
    private final TripStopRepository stops;
    private final BusRepository buses;
    private final BookingRepository bookings;
    private final TicketRepository tickets;
    private final OrderClient orders;

    public TripCancellationService(AuthGateway auth, BusService busService, TripRepository trips, TripStopRepository stops,
                                   BusRepository buses, BookingRepository bookings, TicketRepository tickets,
                                   OrderClient orders) {
        this.auth = auth;
        this.busService = busService;
        this.trips = trips;
        this.stops = stops;
        this.buses = buses;
        this.bookings = bookings;
        this.tickets = tickets;
        this.orders = orders;
    }

    @Transactional
    public TripResponse cancel(UUID userId, UUID orgId, UUID tripId, String reason) {
        OrgInfo org = auth.requireBusManager(userId, orgId);
        Trip trip = trips.lockById(tripId).filter(t -> t.organizationId.equals(orgId))
                .orElseThrow(() -> new ResourceNotFoundException("Trip not found: " + tripId));
        List<Booking> paid = bookings.findByTripIdAndStatusIn(tripId, List.of(BookingStatus.CONFIRMED));
        if (paid.isEmpty()) return busService.cancelTrip(userId, orgId, tripId);
        if (reason == null || reason.isBlank()) {
            throw new BusinessRuleException("CANCEL_REASON_REQUIRED",
                    "A reason is required to cancel a trip with sold tickets, every ticket is refunded in full");
        }
        Map<Integer, Instant> boarding = new HashMap<>();
        for (TripStop s : stops.findByTripIdOrderBySeq(tripId)) if (s.departureAt != null) boarding.put(s.seq, s.departureAt);
        Instant now = Instant.now();
        if (!trip.departureAt.isAfter(now)) {
            throw new BusinessRuleException("TRIP_DEPARTED", "A departed trip cannot be cancelled");
        }
        trip.status = TripStatus.CANCELLED;
        trips.save(trip);
        for (Booking b : bookings.findByTripIdAndStatusIn(tripId, List.of(BookingStatus.HELD, BookingStatus.CONFIRMED))) {
            b.status = BookingStatus.CANCELLED;
            bookings.save(b);
            tickets.findByBookingId(b.id).forEach(t -> {
                t.status = BookingStatus.CANCELLED;
                tickets.save(t);
            });
        }
        // one refund call per order, with all of its bus holds on this trip
        Map<UUID, List<Booking>> byOrder = new LinkedHashMap<>();
        for (Booking b : paid) {
            if (b.orderCorrelationId == null) {
                log.error("Paid bus booking {} has no order id, refund it manually", b.id);
                continue;
            }
            byOrder.computeIfAbsent(UUID.fromString(b.orderCorrelationId), k -> new ArrayList<>()).add(b);
        }
        for (Map.Entry<UUID, List<Booking>> e : byOrder.entrySet()) {
            Booking first = e.getValue().get(0);
            Instant at = boarding.getOrDefault(first.fromSeq, trip.departureAt);
            orders.busCarrierCancel(e.getKey(), new OrderClient.CarrierCancel(
                    e.getValue().stream().map(b -> b.id).toList(), message(org.name(), at, reason)));
        }
        log.info("Trip {} of org {} cancelled by {} with {} paid bookings, reason: {}", tripId, orgId, userId, paid.size(), reason);
        return busService.tripResponse(trip, buses.findById(trip.busId).orElseThrow());
    }

    /** Customer text of section 5.4 (Istanbul time of the passenger's boarding stop). */
    static String message(String company, Instant boardingAt) {
        return message(company, boardingAt, null);
    }

    /** PERSONA-FIXES 6.5: the company's own reason goes to the passengers as a second line "Firmanın açıklaması: ...". */
    static String message(String company, Instant boardingAt, String reason) {
        var local = BusDtos.local(boardingAt);
        String head = (company == null || company.isBlank() ? "Otobüs firması" : company) + " " + DATE.format(local) + " "
                + TIME.format(local) + " seferini iptal etti, ödemeniz iade edildi.";
        String why = reason == null ? "" : reason.strip().replaceAll("\\s+", " ");
        return why.isEmpty() ? head : head + "\nFirmanın açıklaması: " + why;
    }
}
