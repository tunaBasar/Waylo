package com.waylo.busservice.service;

import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.BusDtos;
import com.waylo.busservice.dto.BusDtos.BookingResponse;
import com.waylo.busservice.dto.BusDtos.ETicket;
import com.waylo.busservice.repository.TerminalRepository;
import com.waylo.busservice.repository.TripRepository;
import com.waylo.busservice.repository.TripStopRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;
import java.util.UUID;

/**
 * Customer e-ticket of a bus booking (BUS-COMPLIANCE-CONTRACT.md section 6.2). Same access as GET /api/bus-bookings/{id}
 * (owner or admin), identities always masked. Status CANCELLED drives the "İPTAL EDİLDİ" band in the UI.
 */
@Service
public class ETicketService {

    private final HoldService holds;
    private final OfferService offers;
    private final SalesGate gate;
    private final TripRepository trips;
    private final TripStopRepository stops;
    private final TerminalRepository terminals;

    public ETicketService(HoldService holds, OfferService offers, SalesGate gate, TripRepository trips,
                          TripStopRepository stops, TerminalRepository terminals) {
        this.holds = holds;
        this.offers = offers;
        this.gate = gate;
        this.trips = trips;
        this.stops = stops;
        this.terminals = terminals;
    }

    @Transactional(readOnly = true)
    public ETicket eTicket(UUID bookingId, UUID userId, boolean admin) {
        BookingResponse b = holds.get(bookingId, userId, admin);
        Trip trip = trips.findById(b.tripId()).orElseThrow();
        String from = null, to = null;
        java.time.LocalDateTime boardingAt = null, arrivalAt = null;
        for (TripStop s : stops.findByTripIdOrderBySeq(trip.id)) {
            if (s.seq != b.fromSeq() && s.seq != b.toSeq()) continue;
            String name = terminals.findById(s.terminalId).map(t -> t.city + " - " + t.name).orElse(null);
            if (s.seq == b.fromSeq()) {
                from = name;
                boardingAt = s.departureAt == null ? null : BusDtos.local(s.departureAt);
            } else {
                to = name;
                arrivalAt = s.arrivalAt == null ? null : BusDtos.local(s.arrivalAt);
            }
        }
        AgentProfile agent = gate.agent().orElse(null);
        return new ETicket(b, pnr(b.id()), from, boardingAt, to, arrivalAt, offers.saleInfo(trip),
                agent == null ? null : agent.taxOffice, agent == null ? null : agent.taxNumber);
    }

    /** Short booking code printed on the ticket: first 8 hex digits of the booking id, upper case. */
    static String pnr(UUID bookingId) {
        return bookingId.toString().replace("-", "").substring(0, 8).toUpperCase(Locale.ROOT);
    }
}
