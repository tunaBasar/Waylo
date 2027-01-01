package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.client.OrgInfo;
import com.waylo.busservice.config.BusSettings;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.BusDtos;
import com.waylo.busservice.dto.BusDtos.*;
import com.waylo.busservice.exception.ApiException;
import com.waylo.busservice.exception.ResourceNotFoundException;
import org.springframework.http.HttpStatus;
import com.waylo.busservice.repository.*;
import com.waylo.busservice.rules.SeatRules;
import com.waylo.busservice.rules.Sellability;
import com.waylo.busservice.util.PlaceSearch;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

/** Public search. Sellability is computed at query time; nothing is returned while the legal gate is closed. */
@Service
public class OfferService {

    private final AuthGateway auth;
    private final BusSettings settings;
    private final Clock clock;
    private final TripRepository trips;
    private final TripStopRepository stops;
    private final TripFareRepository fares;
    private final BusRepository buses;
    private final TerminalRepository terminals;
    private final BusDocumentRepository documents;
    private final TicketRepository tickets;
    private final SalesGate gate;
    private final OrganizationSettingsRepository orgSettings;

    public OfferService(AuthGateway auth, BusSettings settings, Clock clock, TripRepository trips,
                        TripStopRepository stops, TripFareRepository fares, BusRepository buses,
                        TerminalRepository terminals, BusDocumentRepository documents, TicketRepository tickets,
                        SalesGate gate, OrganizationSettingsRepository orgSettings) {
        this.gate = gate;
        this.orgSettings = orgSettings;
        this.auth = auth;
        this.settings = settings;
        this.clock = clock;
        this.trips = trips;
        this.stops = stops;
        this.fares = fares;
        this.buses = buses;
        this.terminals = terminals;
        this.documents = documents;
        this.tickets = tickets;
    }

    @Transactional(readOnly = true)
    public List<TripOffer> search(String fromCity, String toCity, LocalDate date) {
        if (!gate.open()) return List.of();
        return window(fromCity, toCity, date, date.plusDays(1));
    }

    /**
     * Low-fare strip: one entry per day of [start, start + days). Built on the same window computation as
     * {@link #search}, grouped by the boarding stop's local date, so the strip never shows a price the list does not.
     */
    @Transactional(readOnly = true)
    public List<BusFareDay> calendar(String fromCity, String toCity, LocalDate start, Integer days) {
        if (fromCity == null || fromCity.isBlank() || toCity == null || toCity.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_CITY", "fromCity and toCity are required");
        }
        int n = days == null ? 7 : days;
        if (start == null || n < 1 || n > 31 || start.isBefore(LocalDate.now(clock.withZone(BusSettings.ZONE)))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DATE_RANGE",
                    "start must be today or later and days between 1 and 31");
        }
        List<TripOffer> offers = gate.open() ? window(fromCity, toCity, start, start.plusDays(n)) : List.of();
        Map<LocalDate, List<TripOffer>> byDay = offers.stream().filter(o -> o.availableSeats() > 0)
                .collect(Collectors.groupingBy(o -> o.departureAt().toLocalDate()));
        List<BusFareDay> result = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            LocalDate d = start.plusDays(i);
            List<TripOffer> day = byDay.getOrDefault(d, List.of());
            if (day.isEmpty()) {
                result.add(new BusFareDay(d, null, null, 0));
            } else {
                TripOffer min = day.stream().min(Comparator.comparing(TripOffer::price)).orElseThrow();
                result.add(new BusFareDay(d, min.price(), min.currency(), day.size()));
            }
        }
        return result;
    }

    /**
     * TRIP-BUDGET-CONTRACT (D141): per destination city the cheapest own trip from {@code origin} on {@code outDate} and back
     * on {@code backDate}, each with at least {@code seats} free seats for the whole party. Outbound: leaves on outDate and
     * arrives the same day if such a trip exists (else the cheapest, flagged {@code arrivesLate}). Two window reads, no
     * query per city. A city without one leg is still listed with that leg null.
     */
    @Transactional(readOnly = true)
    public List<BusDtos.CityTrips> cheapestFrom(String origin, LocalDate outDate, LocalDate backDate, int seats) {
        if (origin == null || origin.isBlank() || outDate == null || backDate == null || backDate.isBefore(outDate) || seats < 1) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SEARCH", "origin, outDate <= backDate and seats >= 1 are required");
        }
        if (!gate.open()) return List.of();
        String home = PlaceSearch.fold(origin);
        Map<String, BusDtos.Leg> out = new java.util.TreeMap<>();
        Map<String, BusDtos.Leg> outLate = new java.util.TreeMap<>();
        Map<String, String> names = new java.util.TreeMap<>();
        for (TripOffer o : window(origin, null, outDate, outDate.plusDays(1))) {
            String key = PlaceSearch.fold(o.toCity());
            if (o.availableSeats() < seats || key == null || key.equals(home)) continue;
            names.putIfAbsent(key, o.toCity());
            boolean inTime = o.arrivalAt() != null && !o.arrivalAt().toLocalDate().isAfter(outDate);
            Map<String, BusDtos.Leg> into = inTime ? out : outLate;
            BusDtos.Leg cur = into.get(key);
            if (cur == null || o.price().compareTo(cur.price()) < 0) into.put(key, BusDtos.Leg.of(o, !inTime));
        }
        Map<String, BusDtos.Leg> back = new java.util.TreeMap<>();
        for (TripOffer o : window(null, origin, backDate, backDate.plusDays(1))) {
            String key = PlaceSearch.fold(o.fromCity());
            if (o.availableSeats() < seats || key == null || key.equals(home)) continue;
            names.putIfAbsent(key, o.fromCity());
            BusDtos.Leg cur = back.get(key);
            if (cur == null || o.price().compareTo(cur.price()) < 0) back.put(key, BusDtos.Leg.of(o, false));
        }
        List<BusDtos.CityTrips> result = new ArrayList<>();
        for (Map.Entry<String, String> e : names.entrySet()) {
            BusDtos.Leg o = out.containsKey(e.getKey()) ? out.get(e.getKey()) : outLate.get(e.getKey());
            result.add(new BusDtos.CityTrips(e.getValue(), o, back.get(e.getKey())));
        }
        return result;
    }

    /** Offers whose boarding stop departs in [from, to) local days; one batch of queries for the whole window. */
    private List<TripOffer> window(String fromCity, String toCity, LocalDate fromDay, LocalDate toDay) {
        Instant now = clock.instant();
        Instant dayStart = fromDay.atStartOfDay(BusSettings.ZONE).toInstant();
        Instant dayEnd = toDay.atStartOfDay(BusSettings.ZONE).toInstant();
        List<Trip> candidates = trips.findByStatusAndDepartureAtBetweenOrderByDepartureAt(TripStatus.PUBLISHED,
                dayStart.minusSeconds(86400L), dayEnd);
        if (candidates.isEmpty()) return List.of();
        List<UUID> ids = candidates.stream().map(t -> t.id).toList();
        Map<UUID, List<TripStop>> stopMap = stops.findByTripIdInOrderBySeq(ids).stream().collect(Collectors.groupingBy(s -> s.tripId));
        Map<UUID, List<TripFare>> fareMap = fares.findByTripIdIn(ids).stream().collect(Collectors.groupingBy(f -> f.tripId));
        Map<UUID, List<Ticket>> ticketMap = java.util.stream.Stream.concat(tickets.findBlockingForTrips(ids, now).stream(),
                SeatBlock.asTickets(tickets.findActiveBlocksForTrips(ids)).stream()).collect(Collectors.groupingBy(t -> t.tripId));
        Map<UUID, Terminal> tm = terminals.findAll().stream().collect(Collectors.toMap(t -> t.id, t -> t));
        Map<UUID, Optional<OrgInfo>> orgs = new HashMap<>();
        Map<String, Boolean> orgOk = new HashMap<>();
        Map<UUID, Optional<Bus>> busCache = new HashMap<>();
        Map<UUID, List<BusDocument>> orgDocs = new HashMap<>();
        Map<UUID, List<BusDocument>> busDocs = new HashMap<>();
        List<TripOffer> result = new ArrayList<>();
        for (Trip trip : candidates) {
            List<TripStop> ss = stopMap.getOrDefault(trip.id, List.of());
            // D141: a null city means "any stop" (every origin or every destination of the trip)
            List<int[]> pairs = new ArrayList<>();
            for (int f = 0; f < ss.size(); f++) {
                if (fromCity != null && f != indexOfCity(ss, tm, fromCity, 0)) continue;
                for (int x = f + 1; x < ss.size(); x++) {
                    if (toCity != null && x != indexOfCity(ss, tm, toCity, f + 1)) continue;
                    pairs.add(new int[] {f, x});
                }
            }
            for (int[] pair : pairs) {
            final int from = pair[0];
            final int to = pair[1];
            TripStop boarding = ss.get(from);
            if (boarding.departureAt.isBefore(dayStart) || !boarding.departureAt.isBefore(dayEnd)) continue;
            if (!boarding.departureAt.minusSeconds(settings.salesCloseMinutes() * 60L).isAfter(now)) continue;
            Optional<TripFare> fare = fareMap.getOrDefault(trip.id, List.of()).stream()
                    .filter(f -> f.fromSeq == from && f.toSeq == to).findFirst();
            if (fare.isEmpty()) continue;
            Bus bus = busCache.computeIfAbsent(trip.busId, buses::findById).orElse(null);
            if (bus == null || !bus.active) continue;
            LocalDate on = LocalDate.ofInstant(boarding.departureAt, BusSettings.ZONE);
            Optional<OrgInfo> org = orgs.computeIfAbsent(trip.organizationId, auth::lookupOrEmpty);
            if (org.isEmpty() || !org.get().active() || !org.get().bus()) continue;
            // Document validity is judged on the boarding day, so the org check is cached per (org, day).
            if (!orgOk.computeIfAbsent(trip.organizationId + "|" + on, k -> Sellability.missingOrgDocuments(
                    orgDocs.computeIfAbsent(trip.organizationId, documents::findByOrganizationIdAndBusIdIsNull), on)
                    .isEmpty())) continue;
            if (!Sellability.missingBusDocuments(busDocs.computeIfAbsent(bus.id, documents::findByBusId), on).isEmpty()) continue;
            int taken = SeatRules.occupied(from, to, ticketMap.getOrDefault(trip.id, List.of())).size();
            Terminal ft = tm.get(ss.get(from).terminalId);
            Terminal tt = tm.get(ss.get(to).terminalId);
            result.add(new TripOffer(trip.id, trip.organizationId, org.get().name(), trip.code, from, to,
                    ft.id, tt.id, ft.city, tt.city, BusDtos.local(boarding.departureAt),
                    BusDtos.local(ss.get(to).arrivalAt), fare.get().price, trip.currency,
                    bus.seatCount - taken, bus.brand, bus.model, bus.layout, ft.name, tt.name, stopViews(ss, tm),
                    bus.wheelchairSpace, bus.rampOrLift));
            }
        }
        result.sort(Comparator.comparing(TripOffer::departureAt));
        return result;
    }

    /** Every stop of the trip in order; the first has no arrival and the last no departure. */
    private static List<TripStopView> stopViews(List<TripStop> ss, Map<UUID, Terminal> tm) {
        List<TripStopView> views = new ArrayList<>(ss.size());
        for (int i = 0; i < ss.size(); i++) {
            TripStop s = ss.get(i);
            Terminal t = tm.get(s.terminalId);
            views.add(new TripStopView(s.seq, t == null ? null : t.city, t == null ? null : t.name,
                    i == 0 || s.arrivalAt == null ? null : BusDtos.local(s.arrivalAt),
                    i == ss.size() - 1 || s.departureAt == null ? null : BusDtos.local(s.departureAt)));
        }
        return views;
    }

    private static int indexOfCity(List<TripStop> ss, Map<UUID, Terminal> tm, String city, int start) {
        String wanted = PlaceSearch.fold(city);
        if (wanted == null) return -1;
        for (int i = start; i < ss.size(); i++) {
            Terminal t = tm.get(ss.get(i).terminalId);
            if (t != null && wanted.equals(PlaceSearch.fold(t.city))) return i;
        }
        return -1;
    }

    @Transactional(readOnly = true)
    public SeatMap seatMap(UUID tripId, int fromSeq, int toSeq) {
        if (!gate.open()) throw new ResourceNotFoundException("Trip not found: " + tripId);
        Trip trip = trips.findById(tripId).filter(t -> t.status == TripStatus.PUBLISHED)
                .orElseThrow(() -> new ResourceNotFoundException("Trip not found: " + tripId));
        Bus bus = buses.findById(trip.busId).orElseThrow();
        List<Ticket> occupying = new ArrayList<>(tickets.findBlocking(tripId, clock.instant()));
        occupying.addAll(SeatBlock.asTickets(tickets.findActiveBlocks(tripId)));
        Map<Integer, Gender> occupied = SeatRules.occupied(fromSeq, toSeq, occupying);
        List<SeatState> seats = new ArrayList<>();
        for (int n = 1; n <= bus.seatCount; n++) {
            seats.add(new SeatState(n, !occupied.containsKey(n), occupied.get(n)));
        }
        return new SeatMap(tripId, bus.layout, bus.rowCount, fromSeq, toSeq, seats,
                orgSettings.allowsMixedNeighbours(trip.organizationId), saleInfo(trip));
    }

    /** Section 6.1: who carries (name, D1/B1 number, address from the company's bus settings) and who sells (Waylo as agent), shown before payment. */
    SaleInfo saleInfo(Trip trip) {
        Optional<BusDocument> authDoc = Sellability.effective(documents.findByOrganizationIdAndBusIdIsNull(trip.organizationId),
                DocumentType.TRANSPORT_AUTHORIZATION);
        String carrier = auth.lookupOrEmpty(trip.organizationId).map(OrgInfo::name).orElse(null);
        AgentProfile agent = gate.agent().orElse(null);
        return new SaleInfo(carrier,
                authDoc.map(d -> d.authorizationType == null ? null : d.authorizationType.name()).orElse(null),
                authDoc.map(d -> d.authorizationNumber).orElse(null),
                agent == null ? null : agent.tradeName, agent == null ? null : agent.mersisNumber,
                agent == null ? null : agent.authorizationNumber, agent == null ? null : agent.address,
                orgSettings.addressOf(trip.organizationId));
    }
}
