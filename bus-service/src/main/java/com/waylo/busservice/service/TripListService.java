package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.config.BusSettings;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.BusDtos;
import com.waylo.busservice.dto.BusDtos.FareResponse;
import com.waylo.busservice.dto.BusDtos.StopResponse;
import com.waylo.busservice.dto.BusDtos.TripResponse;
import com.waylo.busservice.exception.BusinessRuleException;
import com.waylo.busservice.repository.*;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Partner trip list with a window and pages on the server (hog 01.01.2027: a 90 day plan has thousands of trips). One
 * query each for the page, its buses, stops, terminals, fares, taken seats and seat blocks, whatever the page size:
 * never a findAll() of a table and never a query per row.
 */
@Service
public class TripListService {

    public static final int MAX_SIZE = 100;
    public static final int DEFAULT_SIZE = 50;
    static final int DEFAULT_DAYS = 14;
    static final Duration LINES_SINCE = Duration.ofDays(90);

    /** from and to are Istanbul days, to inclusive; desc = newest first ("Geçmiş"). */
    public record Filter(LocalDate from, LocalDate to, TripStatus status, String fromCity, String toCity, boolean desc,
                         int page, int size) { }

    public record TripPage(List<TripResponse> items, int page, int size, long total) { }

    public record Line(String fromCity, String toCity) { }

    private final AuthGateway auth;
    private final TripRepository trips;
    private final TripStopRepository stops;
    private final TerminalRepository terminals;
    private final TripFareRepository fares;
    private final BusRepository buses;
    private final TicketRepository tickets;
    private final Clock clock;

    public TripListService(AuthGateway auth, TripRepository trips, TripStopRepository stops, TerminalRepository terminals,
                           TripFareRepository fares, BusRepository buses, TicketRepository tickets, Clock clock) {
        this.auth = auth;
        this.trips = trips;
        this.stops = stops;
        this.terminals = terminals;
        this.fares = fares;
        this.buses = buses;
        this.tickets = tickets;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public TripPage list(UUID userId, UUID orgId, Filter f) {
        auth.requireBusManager(userId, orgId);
        LocalDate today = LocalDate.now(clock.withZone(BusSettings.ZONE));
        LocalDate from = f.from() != null ? f.from() : (f.to() != null ? f.to().minusDays(DEFAULT_DAYS - 1) : today);
        LocalDate to = f.to() != null ? f.to() : from.plusDays(DEFAULT_DAYS - 1);
        if (to.isBefore(from)) throw new BusinessRuleException("INVALID_RANGE", "to must not be before from");
        if (to.isAfter(from.plusDays(366))) throw new BusinessRuleException("INVALID_RANGE", "The range may be at most one year");
        int size = Math.min(Math.max(f.size() <= 0 ? DEFAULT_SIZE : f.size(), 1), MAX_SIZE);
        int page = Math.max(f.page(), 0);
        Sort sort = f.desc() ? Sort.by(Sort.Direction.DESC, "departureAt").and(Sort.by("id"))
                : Sort.by(Sort.Direction.ASC, "departureAt").and(Sort.by("id"));
        Page<Trip> p = trips.page(orgId, from.atStartOfDay(BusSettings.ZONE).toInstant(),
                to.plusDays(1).atStartOfDay(BusSettings.ZONE).toInstant(), f.status(), blank(f.fromCity()), blank(f.toCity()),
                PageRequest.of(page, size, sort));
        return new TripPage(responses(p.getContent()), page, size, p.getTotalElements());
    }

    /** Given trips of the company (the bookings page names the trips of its bookings), at most one page. */
    @Transactional(readOnly = true)
    public List<TripResponse> byIds(UUID userId, UUID orgId, Collection<UUID> ids) {
        auth.requireBusManager(userId, orgId);
        if (ids.size() > MAX_SIZE) throw new BusinessRuleException("TOO_MANY_IDS", "At most " + MAX_SIZE + " trips at once");
        List<Trip> own = trips.findAllById(ids).stream().filter(t -> t.organizationId.equals(orgId))
                .sorted(Comparator.comparing((Trip t) -> t.departureAt)).toList();
        return responses(own);
    }

    @Transactional(readOnly = true)
    public List<Line> lines(UUID userId, UUID orgId) {
        auth.requireBusManager(userId, orgId);
        return trips.lines(orgId, clock.instant().minus(LINES_SINCE)).stream()
                .map(r -> new Line((String) r[0], (String) r[1])).toList();
    }

    /** The page's details: one query per table, independent of the number of trips. */
    List<TripResponse> responses(List<Trip> list) {
        if (list.isEmpty()) return List.of();
        Set<UUID> ids = list.stream().map(t -> t.id).collect(Collectors.toSet());
        Map<UUID, Bus> busById = buses.findAllById(list.stream().map(t -> t.busId).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(b -> b.id, Function.identity()));
        Map<UUID, List<TripStop>> stopsByTrip = stops.findByTripIdInOrderBySeq(ids).stream()
                .collect(Collectors.groupingBy(s -> s.tripId));
        Map<UUID, Terminal> terminalById = terminals.findAllById(stopsByTrip.values().stream().flatMap(List::stream)
                .map(s -> s.terminalId).collect(Collectors.toSet())).stream().collect(Collectors.toMap(t -> t.id, Function.identity()));
        Map<UUID, List<TripFare>> faresByTrip = fares.findByTripIdIn(ids).stream().collect(Collectors.groupingBy(x -> x.tripId));
        Map<UUID, Set<Integer>> taken = new HashMap<>();
        Stream.concat(tickets.findBlockingForTrips(ids, clock.instant()).stream().map(t -> Map.entry(t.tripId, t.seatNo)),
                        tickets.findActiveBlocksForTrips(ids).stream().map(b -> Map.entry(b.tripId, b.seatNo)))
                .forEach(e -> taken.computeIfAbsent(e.getKey(), k -> new HashSet<>()).add(e.getValue()));
        List<TripResponse> out = new ArrayList<>(list.size());
        for (Trip t : list) {
            List<StopResponse> ss = stopsByTrip.getOrDefault(t.id, List.of()).stream().map(s -> {
                Terminal m = terminalById.get(s.terminalId);
                return new StopResponse(s.seq, s.terminalId, m == null ? null : m.city, m == null ? null : m.name,
                        s.arrivalAt == null ? null : BusDtos.local(s.arrivalAt), s.departureAt == null ? null : BusDtos.local(s.departureAt));
            }).toList();
            List<FareResponse> fs = faresByTrip.getOrDefault(t.id, List.of()).stream()
                    .sorted(Comparator.comparingInt((TripFare x) -> x.fromSeq).thenComparingInt(x -> x.toSeq))
                    .map(x -> new FareResponse(x.fromSeq, x.toSeq, x.price)).toList();
            Bus bus = busById.get(t.busId);
            out.add(new TripResponse(t.id, t.organizationId, t.busId, t.code, t.status, t.currency, ss, fs,
                    taken.getOrDefault(t.id, Set.of()).size(), bus == null ? 0 : bus.seatCount, t.scheduleId));
        }
        return out;
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
