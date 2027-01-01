package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.client.OrgInfo;
import com.waylo.busservice.config.BusSettings;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.BusDtos;
import com.waylo.busservice.dto.BusDtos.BusFareDay;
import com.waylo.busservice.dto.BusDtos.TripOffer;
import com.waylo.busservice.exception.ApiException;
import com.waylo.busservice.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.*;

class OfferServiceCalendarTest {

    private final AuthGateway auth = mock(AuthGateway.class);
    private final TripRepository trips = mock(TripRepository.class);
    private final TripStopRepository stops = mock(TripStopRepository.class);
    private final TripFareRepository fares = mock(TripFareRepository.class);
    private final BusRepository buses = mock(BusRepository.class);
    private final TerminalRepository terminals = mock(TerminalRepository.class);
    private final BusDocumentRepository documents = mock(BusDocumentRepository.class);
    private final TicketRepository tickets = mock(TicketRepository.class);
    // 03:00 on 2027-02-01 in Europe/Istanbul
    private final Clock clock = Clock.fixed(Instant.parse("2027-02-01T00:00:00Z"), ZoneOffset.UTC);
    private final LocalDate today = LocalDate.of(2027, 2, 1);

    private final UUID orgId = UUID.randomUUID();
    private final UUID istanbul = UUID.randomUUID(), ankara = UUID.randomUUID(),
            eskisehir = UUID.randomUUID(), izmir = UUID.randomUUID();
    private final List<Trip> tripStore = new ArrayList<>();
    private final List<TripStop> stopStore = new ArrayList<>();
    private final List<TripFare> fareStore = new ArrayList<>();
    private final List<Ticket> ticketStore = new ArrayList<>();
    private final Map<UUID, Bus> busStore = new HashMap<>();
    private UUID mainBus;

    @BeforeEach
    void setUp() {
        when(terminals.findAll()).thenReturn(List.of(terminal(istanbul, "İstanbul"), terminal(ankara, "Ankara"),
                terminal(eskisehir, "Eskişehir"), terminal(izmir, "İzmir")));
        when(trips.findByStatusAndDepartureAtBetweenOrderByDepartureAt(eq(TripStatus.PUBLISHED), any(), any()))
                .thenAnswer(i -> {
                    Instant from = i.getArgument(1), to = i.getArgument(2);
                    return tripStore.stream().filter(t -> !t.departureAt.isBefore(from) && !t.departureAt.isAfter(to))
                            .sorted(Comparator.comparing((Trip t) -> t.departureAt)).toList();
                });
        when(stops.findByTripIdInOrderBySeq(anyCollection())).thenAnswer(i -> {
            Collection<UUID> ids = i.getArgument(0);
            return stopStore.stream().filter(s -> ids.contains(s.tripId)).toList();
        });
        when(fares.findByTripIdIn(anyCollection())).thenAnswer(i -> {
            Collection<UUID> ids = i.getArgument(0);
            return fareStore.stream().filter(f -> ids.contains(f.tripId)).toList();
        });
        when(tickets.findBlockingForTrips(anyCollection(), any())).thenAnswer(i -> {
            Collection<UUID> ids = i.getArgument(0);
            return ticketStore.stream().filter(t -> ids.contains(t.tripId)).toList();
        });
        when(buses.findById(any())).thenAnswer(i -> Optional.ofNullable(busStore.get((UUID) i.getArgument(0))));
        when(auth.lookupOrEmpty(orgId)).thenReturn(Optional.of(new OrgInfo(orgId, "Acme Bus", "ACTIVE", "BUS", "COMPANY")));
        LocalDate far = LocalDate.of(2030, 1, 1);
        when(documents.findByOrganizationIdAndBusIdIsNull(orgId)).thenReturn(List.of(
                doc(DocumentType.TRANSPORT_AUTHORIZATION, far), doc(DocumentType.TAX_CERTIFICATE, null),
                doc(DocumentType.AGENCY_CONTRACT, null)));
        when(documents.findByBusId(any())).thenReturn(List.of(doc(DocumentType.VEHICLE_REGISTRATION, far),
                doc(DocumentType.VEHICLE_CARD, far), doc(DocumentType.TRAFFIC_INSURANCE, far),
                doc(DocumentType.SEAT_ACCIDENT_INSURANCE, far)));
        mainBus = bus(40, true);
    }

    /** Multi-stop trips, a sold-out trip, a trip inside the sales-close window, an inactive bus, midnight crossings. */
    private void richFixture() {
        // Feb 1, 03:20 local: inside the 30 minute sales-close window
        trip(mainBus, "100.00", stop(ankara, "2027-02-01T00:20:00Z"), stop(izmir, "2027-02-01T08:00:00Z"));
        // Feb 2 multi-stop Ankara -> Eskişehir -> İzmir
        Trip multi = trip(mainBus, "450.00", stop(ankara, "2027-02-02T06:00:00Z"), stop(eskisehir, "2027-02-02T09:00:00Z"),
                stop(izmir, "2027-02-02T14:00:00Z"));
        fare(multi, 0, 1, "200.00");
        fare(multi, 1, 2, "300.00");
        held(multi, 1, 0, 2);
        // Feb 2 sold out (2 seat bus, both taken on the segment)
        Trip soldOut = trip(bus(2, true), "400.00", stop(ankara, "2027-02-02T12:00:00Z"), stop(izmir, "2027-02-02T20:00:00Z"));
        held(soldOut, 1, 0, 1);
        held(soldOut, 2, 0, 1);
        // Feb 3 inactive bus, cheap
        trip(bus(40, false), "50.00", stop(ankara, "2027-02-03T07:00:00Z"), stop(izmir, "2027-02-03T15:00:00Z"));
        // Feb 3 23:30 local, arrives Feb 4
        trip(mainBus, "500.00", stop(ankara, "2027-02-03T20:30:00Z"), stop(izmir, "2027-02-04T05:00:00Z"));
        // Starts Feb 4 22:00 local in İstanbul, boards Ankara Feb 5 01:30 local
        Trip istanbulTrip = trip(mainBus, "380.00", stop(istanbul, "2027-02-04T19:00:00Z"), stop(ankara, "2027-02-04T22:30:00Z"),
                stop(izmir, "2027-02-05T06:00:00Z"));
        fare(istanbulTrip, 1, 2, "380.00");
        // Feb 5 second trip, more expensive
        trip(mainBus, "420.00", stop(ankara, "2027-02-05T10:00:00Z"), stop(izmir, "2027-02-05T18:00:00Z"));
        // Feb 6 trip boarding at Eskişehir only (no Ankara stop): not on the route
        trip(mainBus, "90.00", stop(eskisehir, "2027-02-06T10:00:00Z"), stop(izmir, "2027-02-06T15:00:00Z"));
    }

    private OfferService service(boolean salesEnabled) {
        SalesGate gate = mock(SalesGate.class);
        when(gate.open()).thenReturn(salesEnabled);
        return new OfferService(auth, new BusSettings(salesEnabled, 15, 30), clock, trips, stops, fares, buses,
                terminals, documents, tickets, gate, mock(OrganizationSettingsRepository.class));
    }

    @Test
    void calendarMatchesDaySearchForEveryDay() {
        richFixture();
        List<BusFareDay> days = service(true).calendar("Ankara", "İzmir", today, 7);
        assertThat(days).hasSize(7);
        for (int i = 0; i < 7; i++) {
            BusFareDay day = days.get(i);
            assertThat(day.date()).isEqualTo(today.plusDays(i));
            List<TripOffer> sellable = service(true).search("Ankara", "İzmir", day.date()).stream()
                    .filter(o -> o.availableSeats() > 0).toList();
            assertThat(day.trips()).as("trips on %s", day.date()).isEqualTo(sellable.size());
            BigDecimal min = sellable.stream().map(TripOffer::price).min(Comparator.naturalOrder()).orElse(null);
            assertThat(day.minPrice()).as("minPrice on %s", day.date()).isEqualTo(min);
            assertThat(day.currency()).isEqualTo(min == null ? null : "TRY");
        }
        assertThat(days).extracting(BusFareDay::trips).containsExactly(0, 1, 1, 0, 2, 0, 0);
        assertThat(days).extracting(BusFareDay::minPrice).containsExactly(null, new BigDecimal("450.00"),
                new BigDecimal("500.00"), null, new BigDecimal("380.00"), null, null);
    }

    @Test
    void calendarIssuesOneBatchForTheWholeWindow() {
        richFixture();
        service(true).calendar("Ankara", "İzmir", today, 7);
        verify(trips, times(1)).findByStatusAndDepartureAtBetweenOrderByDepartureAt(eq(TripStatus.PUBLISHED), any(), any());
        verify(stops, times(1)).findByTripIdInOrderBySeq(anyCollection());
        verify(fares, times(1)).findByTripIdIn(anyCollection());
        verify(tickets, times(1)).findBlockingForTrips(anyCollection(), any());
        verify(terminals, times(1)).findAll();
        verify(buses, times(1)).findById(mainBus);
        verify(documents, times(1)).findByOrganizationIdAndBusIdIsNull(orgId);
        verify(documents, times(1)).findByBusId(mainBus);
    }

    @Test
    void cheapestFromArrivesOnTheDayAndHasSeatsForTheParty() {
        // out Feb 2: a cheap night bus arriving Feb 3 and a dearer day bus arriving the same day
        trip(mainBus, "100.00", stop(ankara, "2027-02-02T20:00:00Z"), stop(izmir, "2027-02-03T04:00:00Z"));
        trip(mainBus, "300.00", stop(ankara, "2027-02-02T05:00:00Z"), stop(izmir, "2027-02-02T13:00:00Z"));
        // only a night bus to Eskişehir: kept, flagged late
        Trip night = trip(mainBus, "400.00", stop(ankara, "2027-02-02T20:30:00Z"), stop(eskisehir, "2027-02-02T21:30:00Z"),
                stop(izmir, "2027-02-03T05:00:00Z"));
        fare(night, 0, 1, "90.00");
        // back Feb 5: a one-seat bus is no price for two
        trip(bus(1, true), "200.00", stop(izmir, "2027-02-05T06:00:00Z"), stop(ankara, "2027-02-05T14:00:00Z"));
        trip(mainBus, "250.00", stop(izmir, "2027-02-05T07:00:00Z"), stop(ankara, "2027-02-05T15:00:00Z"));
        List<BusDtos.CityTrips> out = service(true).cheapestFrom("Ankara", today.plusDays(1), today.plusDays(4), 2);
        BusDtos.CityTrips izmirTrips = out.stream().filter(c -> c.city().equals("İzmir")).findFirst().orElseThrow();
        assertThat(izmirTrips.out().price()).isEqualByComparingTo("300.00");
        assertThat(izmirTrips.out().arrivesLate()).isFalse();
        assertThat(izmirTrips.back().price()).isEqualByComparingTo("250.00");
        BusDtos.CityTrips esk = out.stream().filter(c -> c.city().equals("Eskişehir")).findFirst().orElseThrow();
        assertThat(esk.out().price()).isEqualByComparingTo("90.00");
        assertThat(esk.out().arrivesLate()).isTrue();
        assertThat(esk.back()).isNull();
        assertCode(() -> service(true).cheapestFrom("Ankara", today.plusDays(4), today.plusDays(1), 2), "INVALID_SEARCH");
    }

    @Test
    void daysWithoutTripsAreEmpty() {
        List<BusFareDay> days = service(true).calendar("Ankara", "İzmir", today.plusDays(2), null);
        assertThat(days).hasSize(7);
        assertThat(days).allSatisfy(d -> {
            assertThat(d.minPrice()).isNull();
            assertThat(d.currency()).isNull();
            assertThat(d.trips()).isZero();
        });
        assertThat(days.get(0).date()).isEqualTo(today.plusDays(2));
        assertThat(days.get(6).date()).isEqualTo(today.plusDays(8));
    }

    @Test
    void salesDisabledGivesEmptyDaysWithoutQuerying() {
        richFixture();
        List<BusFareDay> days = service(false).calendar("Ankara", "İzmir", today, 3);
        assertThat(days).extracting(BusFareDay::date).containsExactly(today, today.plusDays(1), today.plusDays(2));
        assertThat(days).allSatisfy(d -> assertThat(d.trips()).isZero());
        verifyNoInteractions(trips, stops, fares, tickets);
    }

    @Test
    void cityFilterFoldsTurkishLetters() {
        UUID nevsehir = UUID.randomUUID();
        when(terminals.findAll()).thenReturn(List.of(terminal(istanbul, "İstanbul"), terminal(ankara, "Ankara"),
                terminal(nevsehir, "Nevşehir")));
        trip(mainBus, "150.00", stop(nevsehir, "2027-02-02T06:00:00Z"), stop(ankara, "2027-02-02T09:00:00Z"));
        trip(mainBus, "250.00", stop(istanbul, "2027-02-02T10:00:00Z"), stop(ankara, "2027-02-02T16:00:00Z"));
        LocalDate day = today.plusDays(1);
        assertThat(service(true).search("Nevsehir", "Ankara", day)).hasSize(1);
        assertThat(service(true).search("NEVŞEHİR", "Ankara", day)).hasSize(1);
        assertThat(service(true).search("nevşehir", "ankara", day)).hasSize(1);
        assertThat(service(true).search("istanbul", "Ankara", day)).hasSize(1);
        assertThat(service(true).search("İstanbul", "Ankara", day)).hasSize(1);
        assertThat(service(true).search("Izmir", "Ankara", day)).isEmpty();
    }

    @Test
    void blankCityIsInvalidCity() {
        assertCode(() -> service(true).calendar(" ", "İzmir", today, 7), "INVALID_CITY");
        assertCode(() -> service(true).calendar("Ankara", null, today, 7), "INVALID_CITY");
    }

    @Test
    void badRangeIsInvalidDateRange() {
        assertCode(() -> service(true).calendar("Ankara", "İzmir", null, 7), "INVALID_DATE_RANGE");
        assertCode(() -> service(true).calendar("Ankara", "İzmir", today.minusDays(1), 7), "INVALID_DATE_RANGE");
        assertCode(() -> service(true).calendar("Ankara", "İzmir", today, 0), "INVALID_DATE_RANGE");
        assertCode(() -> service(true).calendar("Ankara", "İzmir", today, 32), "INVALID_DATE_RANGE");
        assertThat(service(true).calendar("Ankara", "İzmir", today, 31)).hasSize(31);
        assertThat(service(true).calendar("Ankara", "İzmir", today, 1)).hasSize(1);
    }

    @Test
    void offerNamesTerminalsAndListsEveryStopInOrder() {
        richFixture();
        TripOffer o = service(true).search("Ankara", "İzmir", today.plusDays(1)).stream()
                .filter(x -> x.stops().size() == 3).findFirst().orElseThrow();
        assertThat(o.fromTerminalName()).isEqualTo("Ankara Otogar");
        assertThat(o.toTerminalName()).isEqualTo("İzmir Otogar");
        assertThat(o.stops()).extracting(BusDtos.TripStopView::seq).containsExactly(0, 1, 2);
        assertThat(o.stops()).extracting(BusDtos.TripStopView::city).containsExactly("Ankara", "Eskişehir", "İzmir");
        assertThat(o.stops()).extracting(BusDtos.TripStopView::terminalName)
                .containsExactly("Ankara Otogar", "Eskişehir Otogar", "İzmir Otogar");
    }

    @Test
    void firstStopHasNoArrivalAndLastStopHasNoDeparture() {
        richFixture();
        TripOffer o = service(true).search("Ankara", "İzmir", today.plusDays(1)).stream()
                .filter(x -> x.stops().size() == 3).findFirst().orElseThrow();
        assertThat(o.stops().get(0).arrivalAt()).isNull();
        assertThat(o.stops().get(0).departureAt()).isEqualTo(LocalDateTime.of(2027, 2, 2, 9, 0));
        assertThat(o.stops().get(1).arrivalAt()).isEqualTo(LocalDateTime.of(2027, 2, 2, 12, 0));
        assertThat(o.stops().get(1).departureAt()).isEqualTo(LocalDateTime.of(2027, 2, 2, 12, 0));
        assertThat(o.stops().get(2).arrivalAt()).isEqualTo(LocalDateTime.of(2027, 2, 2, 17, 0));
        assertThat(o.stops().get(2).departureAt()).isNull();
    }

    @Test
    void searchFromTheMiddleStopKeepsTheFullListAndSegmentSeqs() {
        richFixture();
        TripOffer o = service(true).search("Eskişehir", "İzmir", today.plusDays(1)).get(0);
        assertThat(o.fromSeq()).isEqualTo(1);
        assertThat(o.toSeq()).isEqualTo(2);
        assertThat(o.fromTerminalName()).isEqualTo("Eskişehir Otogar");
        assertThat(o.toTerminalName()).isEqualTo("İzmir Otogar");
        assertThat(o.stops()).hasSize(3);
        assertThat(o.stops().get(0).city()).isEqualTo("Ankara");
    }

    private void assertCode(org.assertj.core.api.ThrowableAssert.ThrowingCallable call, String code) {
        assertThatThrownBy(call).isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).getCode()).isEqualTo(code);
    }

    private Trip trip(UUID busId, String fullPrice, TripStop... ss) {
        Trip t = new Trip();
        t.id = UUID.randomUUID();
        t.organizationId = orgId;
        t.busId = busId;
        t.code = "AC" + tripStore.size();
        t.status = TripStatus.PUBLISHED;
        t.currency = "TRY";
        t.departureAt = ss[0].departureAt;
        for (int i = 0; i < ss.length; i++) {
            ss[i].tripId = t.id;
            ss[i].seq = i;
            stopStore.add(ss[i]);
        }
        tripStore.add(t);
        fare(t, 0, ss.length - 1, fullPrice);
        return t;
    }

    private TripStop stop(UUID terminal, String at) {
        TripStop s = new TripStop();
        s.id = UUID.randomUUID();
        s.terminalId = terminal;
        s.arrivalAt = Instant.parse(at);
        s.departureAt = Instant.parse(at);
        return s;
    }

    private void fare(Trip t, int from, int to, String price) {
        TripFare f = new TripFare();
        f.id = UUID.randomUUID();
        f.tripId = t.id;
        f.fromSeq = from;
        f.toSeq = to;
        f.price = new BigDecimal(price);
        fareStore.add(f);
    }

    private void held(Trip t, int seat, int from, int to) {
        Ticket k = new Ticket();
        k.id = UUID.randomUUID();
        k.tripId = t.id;
        k.seatNo = seat;
        k.fromSeq = from;
        k.toSeq = to;
        k.gender = Gender.MALE;
        k.status = BookingStatus.HELD;
        k.holdExpiresAt = Instant.parse("2027-02-01T00:10:00Z");
        ticketStore.add(k);
    }

    private UUID bus(int seats, boolean active) {
        Bus b = new Bus();
        b.id = UUID.randomUUID();
        b.organizationId = orgId;
        b.layout = SeatLayout.TWO_PLUS_TWO;
        b.rowCount = 10;
        b.seatCount = seats;
        b.active = active;
        b.brand = "Mercedes";
        b.model = "Travego";
        busStore.put(b.id, b);
        return b.id;
    }

    private Terminal terminal(UUID id, String city) {
        Terminal t = new Terminal();
        t.id = id;
        t.city = city;
        t.name = city + " Otogar";
        t.active = true;
        return t;
    }

    private BusDocument doc(DocumentType type, LocalDate until) {
        BusDocument d = new BusDocument();
        d.type = type;
        d.status = DocumentStatus.APPROVED;
        d.validUntil = until;
        if (type == DocumentType.TRANSPORT_AUTHORIZATION) d.authorizationType = AuthorizationType.D1;
        d.createdAt = Instant.now();
        return d;
    }
}
