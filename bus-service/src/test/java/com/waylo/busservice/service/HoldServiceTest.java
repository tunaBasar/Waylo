package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.client.OrgInfo;
import com.waylo.busservice.config.BusSettings;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.BusDtos.HoldDto;
import com.waylo.busservice.dto.BusDtos.HoldRequest;
import com.waylo.busservice.dto.BusDtos.PassengerItem;
import com.waylo.busservice.exception.BusinessRuleException;
import com.waylo.busservice.exception.ConflictException;
import com.waylo.busservice.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.locks.ReentrantLock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class HoldServiceTest {

    private final AuthGateway auth = mock(AuthGateway.class);
    private final TripRepository trips = mock(TripRepository.class);
    private final TripStopRepository stops = mock(TripStopRepository.class);
    private final TripFareRepository fares = mock(TripFareRepository.class);
    private final BusRepository buses = mock(BusRepository.class);
    private final TerminalRepository terminals = mock(TerminalRepository.class);
    private final BusDocumentRepository documents = mock(BusDocumentRepository.class);
    private final BookingRepository bookings = mock(BookingRepository.class);
    private final TicketRepository tickets = mock(TicketRepository.class);
    private final OrganizationSettingsRepository orgSettings = mock(OrganizationSettingsRepository.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-02-01T00:00:00Z"), ZoneOffset.UTC);

    private final UUID orgId = UUID.randomUUID();
    private final ReentrantLock tripLock = new ReentrantLock();
    // in-memory "database", guarded by the trip lock like the real FOR UPDATE
    private final Map<String, Booking> byKey = new ConcurrentHashMap<>();
    private final Map<UUID, Booking> byId = new ConcurrentHashMap<>();
    private final List<Ticket> ticketStore = new CopyOnWriteArrayList<>();
    private Trip trip;
    private Bus bus;
    private HoldService service;

    @BeforeEach
    void setUp() { build(); }

    private void build() {
        trip = new Trip();
        trip.id = UUID.randomUUID();
        trip.organizationId = orgId;
        trip.busId = UUID.randomUUID();
        trip.status = TripStatus.PUBLISHED;
        trip.currency = "TRY";
        trip.departureAt = Instant.parse("2027-02-02T19:00:00Z");
        bus = new Bus();
        bus.id = trip.busId;
        bus.organizationId = orgId;
        bus.layout = SeatLayout.TWO_PLUS_TWO;
        bus.rowCount = 10;
        bus.seatCount = 40;
        bus.active = true;
        service = new HoldService(auth, new BusSettings(true, 15, 30), clock, trips, stops, fares, buses,
                terminals, documents, bookings, tickets, openGate(true), orgSettings);

        UUID t1 = UUID.randomUUID(), t2 = UUID.randomUUID(), t3 = UUID.randomUUID();
        List<TripStop> ss = List.of(stop(0, t1, "2027-02-02T19:00:00Z"), stop(1, t2, "2027-02-02T22:00:00Z"),
                stop(2, t3, "2027-02-03T01:00:00Z"));
        when(stops.findByTripIdOrderBySeq(trip.id)).thenReturn(ss);
        when(terminals.findAllById(any())).thenReturn(List.of(terminal(t1, "Ankara"), terminal(t2, "Bolu"), terminal(t3, "Istanbul")));
        when(trips.lockById(trip.id)).thenAnswer(i -> {
            tripLock.lock(); // released by the test thread wrapper, like a commit
            return Optional.of(trip);
        });
        when(buses.findById(bus.id)).thenReturn(Optional.of(bus));
        when(auth.lookupOrEmpty(orgId)).thenReturn(Optional.of(new OrgInfo(orgId, "Acme Bus", "ACTIVE", "BUS", "COMPANY")));
        LocalDate far = LocalDate.of(2030, 1, 1);
        when(documents.findByOrganizationIdAndBusIdIsNull(orgId)).thenReturn(List.of(
                doc(DocumentType.TRANSPORT_AUTHORIZATION, far), doc(DocumentType.TAX_CERTIFICATE, null),
                doc(DocumentType.AGENCY_CONTRACT, null)));
        when(documents.findByBusId(bus.id)).thenReturn(List.of(doc(DocumentType.VEHICLE_REGISTRATION, far),
                doc(DocumentType.VEHICLE_CARD, far), doc(DocumentType.TRAFFIC_INSURANCE, far),
                doc(DocumentType.SEAT_ACCIDENT_INSURANCE, far)));
        TripFare full = fare(0, 2, "500.00");
        TripFare first = fare(0, 1, "300.00");
        TripFare second = fare(1, 2, "250.00");
        for (TripFare f : List.of(full, first, second)) {
            when(fares.findByTripIdAndFromSeqAndToSeq(trip.id, f.fromSeq, f.toSeq)).thenReturn(Optional.of(f));
        }
        when(bookings.findByIdempotencyKey(any())).thenAnswer(i -> Optional.ofNullable(byKey.get(i.getArgument(0))));
        when(bookings.findById(any(UUID.class))).thenAnswer(i -> Optional.ofNullable(byId.get(i.getArgument(0))));
        when(bookings.saveAndFlush(any(Booking.class))).thenAnswer(i -> store(i.getArgument(0)));
        when(bookings.save(any(Booking.class))).thenAnswer(i -> store(i.getArgument(0)));
        when(tickets.findBlocking(any(), any())).thenAnswer(i -> new ArrayList<>(ticketStore.stream()
                .filter(t -> t.status == BookingStatus.CONFIRMED
                        || (t.status == BookingStatus.HELD && t.holdExpiresAt.isAfter(i.getArgument(1)))).toList()));
        when(tickets.saveAll(any())).thenAnswer(i -> {
            Iterable<Ticket> in = i.getArgument(0);
            for (Ticket t : in) if (!ticketStore.contains(t)) ticketStore.add(t);
            return in;
        });
        when(tickets.findByBookingId(any())).thenAnswer(i -> ticketStore.stream()
                .filter(t -> t.bookingId.equals(i.getArgument(0))).toList());
    }

    private Booking store(Booking b) {
        byKey.put(b.idempotencyKey, b);
        byId.put(b.id, b);
        return b;
    }

    private TripStop stop(int seq, UUID terminal, String dep) {
        TripStop s = new TripStop();
        s.id = UUID.randomUUID();
        s.tripId = trip.id;
        s.seq = seq;
        s.terminalId = terminal;
        s.arrivalAt = Instant.parse(dep);
        s.departureAt = Instant.parse(dep);
        return s;
    }

    private Terminal terminal(UUID id, String city) {
        Terminal t = new Terminal();
        t.id = id;
        t.city = city;
        t.name = city + " Otogar";
        t.active = true;
        return t;
    }

    private TripFare fare(int from, int to, String price) {
        TripFare f = new TripFare();
        f.tripId = trip.id;
        f.fromSeq = from;
        f.toSeq = to;
        f.price = new BigDecimal(price);
        return f;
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

    private HoldRequest req(String key, int from, int to, PassengerItem... ps) {
        return new HoldRequest(trip.id, from, to, List.of(ps), UUID.randomUUID(), key, "corr",
                "+90 532 000 00 00", "ayse@example.com", true);
    }

    @Test
    void holdWithoutKvkkConsentIsRejected() {
        HoldRequest noConsent = new HoldRequest(trip.id, 0, 2, List.of(p(1, Gender.MALE)), UUID.randomUUID(), "k-kvkk",
                "corr", "+90 532 000 00 00", "ayse@example.com", false);
        assertThatThrownBy(() -> tx(noConsent))
                .isInstanceOf(BusinessRuleException.class)
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("KVKK_CONSENT_REQUIRED");
        assertThat(byKey).isEmpty();
    }

    @Test
    void holdStoresContactConsentTimeAndDisabilityFlag() {
        HoldRequest r = new HoldRequest(trip.id, 0, 2,
                List.of(new PassengerItem(1, "Ayse Yilmaz", Gender.FEMALE, "TCKN", tckn(1), null, true, ADULT, null, null, null)),
                UUID.randomUUID(), "k-contact", "corr", " +90 532 000 00 00 ", "ayse@example.com", true);
        tx(r);
        Booking b = byKey.get("k-contact");
        assertThat(b.contactPhone).isEqualTo("+90 532 000 00 00");
        assertThat(b.contactEmail).isEqualTo("ayse@example.com");
        assertThat(b.kvkkConsentAt).isEqualTo(clock.instant());
        assertThat(ticketStore).singleElement().satisfies(t -> assertThat(t.disabled).isTrue());
    }

    @Test
    void companyThatAllowsMixedNeighboursSellsTheSeatNextToTheOtherGender() {
        tx(req("k-a", 0, 2, p(1, Gender.FEMALE)));
        assertThatThrownBy(() -> tx(req("k-b", 0, 2, p(2, Gender.MALE))))
                .isInstanceOf(BusinessRuleException.class)
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("SEAT_GENDER_CONFLICT");
        when(orgSettings.allowsMixedNeighbours(orgId)).thenReturn(true);
        tx(req("k-c", 0, 2, p(2, Gender.MALE)));
        assertThat(byKey).containsKey("k-c");
    }

    static final LocalDate ADULT = LocalDate.of(1990, 5, 1);

    private PassengerItem p(int seat, Gender g) { return p(seat, g, ADULT, null, null, null); }

    private PassengerItem p(int seat, Gender g, LocalDate birth, String guardianName, String guardianPhone, Integer guardianSeat) {
        return new PassengerItem(seat, "Ayse Yilmaz", g, "TCKN", tckn(seat), null, null, birth, guardianName, guardianPhone,
                guardianSeat);
    }

    @Test
    void seatSoldByTheCompanyIsTakenForCustomersOnOverlappingSegmentsOnly() {
        SeatBlock b = new SeatBlock();
        b.id = UUID.randomUUID();
        b.tripId = trip.id;
        b.seatNo = 9;
        b.fromSeq = 0;
        b.toSeq = 1;
        when(tickets.findActiveBlocks(trip.id)).thenReturn(List.of(b));
        assertThatThrownBy(() -> tx(req("k-blk", 0, 2, p(9, Gender.MALE)))).isInstanceOf(ConflictException.class);
        tx(req("k-blk2", 1, 2, p(9, Gender.MALE)));
        assertThat(byKey).containsKey("k-blk2");
    }

    @Test
    void minorWithoutGuardianIsRejectedWithThePassengerNumber() {
        // departure 2027-02-02 22:00 Istanbul: born 2010-01-01 is 17
        assertThatThrownBy(() -> tx(req("k-minor", 0, 2, p(1, Gender.FEMALE), p(2, Gender.FEMALE, LocalDate.of(2010, 1, 1), null, null, null))))
                .isInstanceOf(BusinessRuleException.class)
                .satisfies(e -> assertThat(e.getMessage()).startsWith("Passenger 2 (seat 2)"))
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("GUARDIAN_REQUIRED");
        assertThat(byKey).isEmpty();
    }

    @Test
    void adultOfTheSameBookingCanBeTheGuardianThenOnlyThePhoneIsAsked() {
        tx(req("k-g", 0, 2, p(1, Gender.FEMALE), p(2, Gender.FEMALE, LocalDate.of(2015, 6, 1), null, "0532 111 22 33", 1)));
        Ticket child = ticketStore.stream().filter(t -> t.seatNo == 2).findFirst().orElseThrow();
        assertThat(child.guardianName).isEqualTo("Ayse Yilmaz");
        assertThat(child.guardianPhone).isEqualTo("0532 111 22 33");
        assertThat(child.birthDate).isEqualTo(LocalDate.of(2015, 6, 1));
        Ticket adult = ticketStore.stream().filter(t -> t.seatNo == 1).findFirst().orElseThrow();
        assertThat(adult.guardianName).isNull();
        assertThat(adult.birthDate).isEqualTo(ADULT);
    }

    @Test
    void missingOrFutureBirthDateIsInvalid() {
        assertThatThrownBy(() -> tx(req("k-nb", 0, 2, p(1, Gender.FEMALE, null, null, null, null))))
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("INVALID_BIRTH_DATE");
        assertThatThrownBy(() -> tx(req("k-fb", 0, 2, p(1, Gender.FEMALE, LocalDate.of(2027, 3, 1), null, null, null))))
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("INVALID_BIRTH_DATE");
    }

    @Test
    void ageCountsOnTheIstanbulDepartureDayNotTheUtcDay() {
        // 2027-02-02T22:30Z is 2027-02-03 01:30 in Istanbul: born 2009-02-03 is already 18 there
        UUID t1 = UUID.randomUUID(), t2 = UUID.randomUUID(), t3 = UUID.randomUUID();
        when(stops.findByTripIdOrderBySeq(trip.id)).thenReturn(List.of(stop(0, t1, "2027-02-02T22:30:00Z"),
                stop(1, t2, "2027-02-03T01:00:00Z"), stop(2, t3, "2027-02-03T04:00:00Z")));
        tx(req("k-tz", 0, 2, p(1, Gender.MALE, LocalDate.of(2009, 2, 3), null, null, null)));
        assertThat(ticketStore).singleElement().satisfies(t -> assertThat(t.guardianName).isNull());
    }

    /** Valid TCKN derived from the seat number (the check digits come from the algorithm). */
    static String tckn(int seed) {
        int[] d = new int[11];
        d[0] = 1;
        for (int i = 1; i < 9; i++) d[i] = (seed * (i + 3) + i) % 10;
        d[9] = Math.floorMod((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7]), 10);
        int sum = 0;
        for (int i = 0; i < 10; i++) sum += d[i];
        d[10] = sum % 10;
        StringBuilder sb = new StringBuilder();
        for (int x : d) sb.append(x);
        return sb.toString();
    }

    /** Runs hold() the way a transaction would: trip lock held until the call returns. */
    private HoldDto tx(HoldRequest r) {
        try {
            return service.hold(r);
        } finally {
            while (tripLock.isHeldByCurrentThread()) tripLock.unlock();
        }
    }

    @Test
    void holdsSeatsAndPricesFromFare() {
        HoldDto h = tx(req("k1", 0, 2, p(1, Gender.FEMALE), p(2, Gender.FEMALE)));
        assertThat(h.totalAmount()).isEqualByComparingTo("1000.00");
        assertThat(h.seatNos()).containsExactly(1, 2);
        assertThat(h.status()).isEqualTo(BookingStatus.HELD);
        assertThat(h.fromCity()).isEqualTo("Ankara");
        assertThat(h.toCity()).isEqualTo("Istanbul");
        assertThat(h.companyName()).isEqualTo("Acme Bus");
        assertThat(h.expiresAt()).isEqualTo(Instant.parse("2027-02-01T00:15:00Z"));
    }

    private static SalesGate openGate(boolean open) {
        SalesGate gate = mock(SalesGate.class);
        when(gate.open()).thenReturn(open);
        return gate;
    }

    @Test
    void salesDisabledRejectsHoldWith422Code() {
        service = new HoldService(auth, new BusSettings(false, 15, 30), clock, trips, stops, fares, buses,
                terminals, documents, bookings, tickets, openGate(false), orgSettings);
        assertThatThrownBy(() -> tx(req("k1", 0, 2, p(1, Gender.MALE))))
                .isInstanceOf(BusinessRuleException.class)
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("BUS_SALES_DISABLED");
    }

    @Test
    void sameIdempotencyKeyReturnsSameHold() {
        HoldDto a = tx(req("same", 0, 2, p(3, Gender.MALE)));
        HoldDto b = tx(req("same", 0, 2, p(3, Gender.MALE)));
        assertThat(b.holdId()).isEqualTo(a.holdId());
        assertThat(ticketStore).hasSize(1);
    }

    @Test
    void sameSeatOnOverlappingSegmentIsTaken() {
        tx(req("a", 0, 1, p(5, Gender.MALE)));
        assertThatThrownBy(() -> tx(req("b", 0, 2, p(5, Gender.MALE)))).isInstanceOf(ConflictException.class)
                .extracting(e -> ((ConflictException) e).getCode()).isEqualTo("SEAT_TAKEN");
        tx(req("c", 1, 2, p(5, Gender.MALE))); // freed after Bolu
    }

    @Test
    void genderRuleAppliesAcrossBookings() {
        tx(req("a", 0, 2, p(1, Gender.FEMALE)));
        assertThatThrownBy(() -> tx(req("b", 0, 2, p(2, Gender.MALE)))).isInstanceOf(BusinessRuleException.class)
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("SEAT_GENDER_CONFLICT");
    }

    @Test
    void closedSalesAndUnknownSegmentAndMissingDocs() {
        trip.departureAt = Instant.parse("2027-02-01T00:10:00Z");
        List<TripStop> ss = stops.findByTripIdOrderBySeq(trip.id);
        ss.get(0).departureAt = Instant.parse("2027-02-01T00:10:00Z");
        assertThatThrownBy(() -> tx(req("a", 0, 2, p(1, Gender.MALE)))).hasMessageContaining("closed");
        ss.get(0).departureAt = Instant.parse("2027-02-02T19:00:00Z");
        assertThatThrownBy(() -> tx(req("b", 0, 5, p(1, Gender.MALE)))).hasMessageContaining("outside the route");
        when(documents.findByBusId(bus.id)).thenReturn(List.of());
        assertThatThrownBy(() -> tx(req("c", 0, 2, p(1, Gender.MALE)))).hasMessageContaining("Bus is not sellable");
    }

    @Test
    void confirmReleaseAndExpire() {
        HoldDto h = tx(req("k", 0, 2, p(1, Gender.MALE)));
        assertThat(service.confirm(h.holdId()).status()).isEqualTo(BookingStatus.CONFIRMED);
        assertThat(ticketStore).allMatch(t -> t.status == BookingStatus.CONFIRMED);
        assertThat(service.release(h.holdId()).status()).isEqualTo(BookingStatus.CANCELLED);
        assertThat(service.release(h.holdId()).status()).isEqualTo(BookingStatus.CANCELLED);
        assertThatThrownBy(() -> service.confirm(h.holdId())).isInstanceOf(ConflictException.class);
    }

    @Test
    void expiredHoldCannotBeConfirmedAndSeatIsFreeAgain() {
        HoldDto h = tx(req("k", 0, 2, p(1, Gender.MALE)));
        byId.get(h.holdId()).holdExpiresAt = Instant.parse("2027-01-31T23:00:00Z");
        ticketStore.forEach(t -> t.holdExpiresAt = Instant.parse("2027-01-31T23:00:00Z"));
        assertThatThrownBy(() -> service.confirm(h.holdId())).isInstanceOf(ConflictException.class);
        tx(req("other", 0, 2, p(1, Gender.MALE)));
        when(bookings.findExpiredHolds(any())).thenReturn(List.of(byId.get(h.holdId())));
        assertThat(service.expireOverdue()).isEqualTo(1);
        assertThat(byId.get(h.holdId()).status).isEqualTo(BookingStatus.EXPIRED);
    }

    @Test
    void extendMovesBookingAndTicketExpiryAndNeverShortens() {
        HoldDto h = tx(req("k", 0, 2, p(1, Gender.MALE)));
        Instant until = clock.instant().plus(Duration.ofHours(24));
        assertThat(service.extend(h.holdId(), until).expiresAt()).isEqualTo(until);
        assertThat(byId.get(h.holdId()).holdExpiresAt).isEqualTo(until);
        assertThat(ticketStore).allMatch(t -> t.holdExpiresAt.equals(until));
        assertThat(service.extend(h.holdId(), clock.instant().plus(Duration.ofHours(2))).expiresAt()).isEqualTo(until);
        assertThat(byId.get(h.holdId()).holdExpiresAt).isEqualTo(until);
    }

    @Test
    void extendRejectsTooLongPastAndNonHeldHolds() {
        HoldDto h = tx(req("k", 0, 2, p(1, Gender.MALE)));
        assertThatThrownBy(() -> service.extend(h.holdId(), clock.instant().plus(Duration.ofHours(24).plusMinutes(6))))
                .isInstanceOf(ConflictException.class).hasMessageContaining("24 hours");
        assertThatThrownBy(() -> service.extend(h.holdId(), clock.instant().minusSeconds(1)))
                .isInstanceOf(ConflictException.class);
        service.confirm(h.holdId());
        assertThatThrownBy(() -> service.extend(h.holdId(), clock.instant().plusSeconds(3600)))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void parallelHoldsOnOneSeatYieldExactlyOneSuccess() throws Exception {
        int n = 16;
        ExecutorService pool = Executors.newFixedThreadPool(n);
        CountDownLatch start = new CountDownLatch(1);
        AtomicInteger ok = new AtomicInteger();
        AtomicInteger taken = new AtomicInteger();
        List<Future<?>> fs = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            String key = "par-" + i;
            fs.add(pool.submit(() -> {
                start.await();
                try {
                    tx(req(key, 0, 2, p(7, Gender.MALE)));
                    ok.incrementAndGet();
                } catch (ConflictException ex) {
                    if ("SEAT_TAKEN".equals(ex.getCode())) taken.incrementAndGet();
                }
                return null;
            }));
        }
        start.countDown();
        for (Future<?> f : fs) f.get(20, TimeUnit.SECONDS);
        pool.shutdown();
        assertThat(ok.get()).isEqualTo(1);
        assertThat(taken.get()).isEqualTo(n - 1);
        assertThat(ticketStore).hasSize(1);
    }

    @Test
    void parallelSameKeyCreatesOneBooking() throws Exception {
        int n = 8;
        ExecutorService pool = Executors.newFixedThreadPool(n);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<HoldDto>> fs = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            fs.add(pool.submit(() -> {
                start.await();
                return tx(req("dup", 0, 2, p(9, Gender.FEMALE)));
            }));
        }
        start.countDown();
        Set<UUID> ids = new HashSet<>();
        for (Future<HoldDto> f : fs) ids.add(f.get(20, TimeUnit.SECONDS).holdId());
        pool.shutdown();
        assertThat(ids).hasSize(1);
        assertThat(ticketStore).hasSize(1);
    }
}
