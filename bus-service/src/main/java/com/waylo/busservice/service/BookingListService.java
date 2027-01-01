package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.config.BusSettings;
import com.waylo.busservice.domain.Booking;
import com.waylo.busservice.domain.BookingStatus;
import com.waylo.busservice.dto.BusDtos.BookingResponse;
import com.waylo.busservice.exception.BusinessRuleException;
import com.waylo.busservice.repository.BookingRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Partner "Biletler" with a window and pages on the server (hog 01.01.2027): by the boarding time of the passenger's stop,
 * status tab, search in the order code, a passenger name or the trip code. The page, its count, its tickets and its
 * trips are one query each (BusService.toBookingResponses batches tickets and trips), whatever the page size.
 */
@Service
public class BookingListService {

    public static final int MAX_SIZE = 100;
    static final int DEFAULT_SIZE = 50;
    static final int DEFAULT_DAYS = 14;

    /** status null = sold and cancelled; from/to Istanbul days, to inclusive; desc newest first. */
    public record Filter(LocalDate from, LocalDate to, BookingStatus status, String q, boolean desc, int page, int size) { }

    public record BookingPage(List<BookingResponse> items, int page, int size, long total) { }

    private final AuthGateway auth;
    private final BookingRepository bookings;
    private final com.waylo.busservice.repository.TicketRepository tickets;
    private final com.waylo.busservice.repository.TripRepository trips;
    private final Clock clock;

    public BookingListService(AuthGateway auth, BookingRepository bookings, com.waylo.busservice.repository.TicketRepository tickets,
                              com.waylo.busservice.repository.TripRepository trips, Clock clock) {
        this.auth = auth;
        this.bookings = bookings;
        this.tickets = tickets;
        this.trips = trips;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public BookingPage list(UUID userId, UUID orgId, Filter f) {
        auth.requireBusDesk(userId, orgId); // D128: owner and staff (BUS_DESK), identities masked
        LocalDate today = LocalDate.now(clock.withZone(BusSettings.ZONE));
        LocalDate from = f.from() != null ? f.from() : (f.to() != null ? f.to().minusDays(DEFAULT_DAYS - 1) : today);
        LocalDate to = f.to() != null ? f.to() : from.plusDays(DEFAULT_DAYS - 1);
        if (to.isBefore(from) || to.isAfter(from.plusDays(366))) {
            throw new BusinessRuleException("INVALID_RANGE", "to must be from to at most one year after from");
        }
        if (f.status() != null && f.status() != BookingStatus.CONFIRMED && f.status() != BookingStatus.CANCELLED) {
            throw new BusinessRuleException("INVALID_STATUS", "status must be CONFIRMED or CANCELLED");
        }
        List<BookingStatus> statuses = f.status() == null ? List.of(BookingStatus.CONFIRMED, BookingStatus.CANCELLED) : List.of(f.status());
        int size = Math.min(Math.max(f.size() <= 0 ? DEFAULT_SIZE : f.size(), 1), MAX_SIZE);
        int page = Math.max(f.page(), 0);
        Page<Booking> p = bookings.page(orgId, statuses, from.atStartOfDay(BusSettings.ZONE).toInstant(),
                to.plusDays(1).atStartOfDay(BusSettings.ZONE).toInstant(), pattern(f.q()), f.desc(), PageRequest.of(page, size));
        return new BookingPage(responses(p.getContent()), page, size, p.getTotalElements());
    }

    /** Tickets and trips of the page in one query each; identities masked like the old list (the manifest has them). */
    private List<BookingResponse> responses(List<Booking> list) {
        if (list.isEmpty()) return List.of();
        var byBooking = tickets.findByBookingIdIn(list.stream().map(b -> b.id).toList()).stream()
                .collect(java.util.stream.Collectors.groupingBy(t -> t.bookingId));
        var tripMap = trips.findAllById(list.stream().map(b -> b.tripId).collect(java.util.stream.Collectors.toSet())).stream()
                .collect(java.util.stream.Collectors.toMap(t -> t.id, t -> t));
        return list.stream().map(b -> BusService.bookingResponse(b, byBooking.getOrDefault(b.id, List.of()), tripMap.get(b.tripId), false)).toList();
    }

    /** "%abc%" lower case, "#" of an order code removed, LIKE wildcards of the input escaped away; null for no search. */
    static String pattern(String q) {
        if (q == null) return null;
        String s = q.trim().replaceFirst("^#", "").replace("%", "").replace("_", "").toLowerCase(Locale.ROOT);
        return s.length() < 2 ? null : "%" + s + "%";
    }
}
