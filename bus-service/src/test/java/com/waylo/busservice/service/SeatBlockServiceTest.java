package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.SeatPlanDtos.*;
import com.waylo.busservice.exception.BusinessRuleException;
import com.waylo.busservice.exception.ConflictException;
import com.waylo.busservice.repository.*;
import com.waylo.busservice.rules.SeatBlockRules;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.*;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** DECISIONS-3112 3.2: segment rule, neighbour gender rule and the seat plan states. */
class SeatBlockServiceTest {

    private final AuthGateway auth = mock(AuthGateway.class);
    private final TripRepository trips = mock(TripRepository.class);
    private final TripStopRepository stops = mock(TripStopRepository.class);
    private final TerminalRepository terminals = mock(TerminalRepository.class);
    private final BusRepository buses = mock(BusRepository.class);
    private final TicketRepository tickets = mock(TicketRepository.class);
    private final SeatBlockRepository blocks = mock(SeatBlockRepository.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-02-01T00:00:00Z"), ZoneOffset.UTC);
    private final UUID org = UUID.randomUUID();
    private final UUID user = UUID.randomUUID();
    private final List<Ticket> live = new ArrayList<>();
    private final List<SeatBlock> saved = new ArrayList<>();
    private Trip trip;
    private SeatBlockService service;

    @BeforeEach
    void setUp() {
        trip = new Trip();
        trip.id = UUID.randomUUID();
        trip.organizationId = org;
        trip.busId = UUID.randomUUID();
        trip.status = TripStatus.PUBLISHED;
        trip.code = "T1";
        trip.departureAt = Instant.parse("2027-02-02T19:00:00Z");
        Bus bus = new Bus();
        bus.id = trip.busId;
        bus.layout = SeatLayout.TWO_PLUS_TWO;
        bus.rowCount = 10;
        bus.seatCount = 40;
        List<TripStop> ss = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            TripStop s = new TripStop();
            s.seq = i;
            s.tripId = trip.id;
            s.terminalId = UUID.randomUUID();
            s.departureAt = trip.departureAt.plusSeconds(3600L * 3 * i);
            ss.add(s);
        }
        when(trips.lockById(trip.id)).thenReturn(Optional.of(trip));
        when(trips.findById(trip.id)).thenReturn(Optional.of(trip));
        when(stops.findByTripIdOrderBySeq(trip.id)).thenReturn(ss);
        when(buses.findById(bus.id)).thenReturn(Optional.of(bus));
        when(tickets.findBlocking(any(), any())).thenAnswer(i -> live);
        when(blocks.findByTripIdAndReleasedAtIsNullOrderBySeatNo(trip.id)).thenAnswer(i -> saved.stream().filter(b -> b.releasedAt == null).toList());
        when(blocks.saveAllAndFlush(any())).thenAnswer(i -> { Iterable<SeatBlock> in = i.getArgument(0); in.forEach(saved::add); return in; });
        service = new SeatBlockService(auth, clock, trips, stops, terminals, buses, tickets, blocks);
    }

    private Ticket ticket(int seat, int from, int to, Gender g, BookingStatus st) {
        Ticket t = new Ticket();
        t.id = UUID.randomUUID();
        t.tripId = trip.id;
        t.seatNo = seat;
        t.fromSeq = from;
        t.toSeq = to;
        t.gender = g;
        t.status = st;
        return t;
    }

    private SeatBlockRequest req(int from, int to, SeatBlockItem... seats) { return new SeatBlockRequest(from, to, List.of(seats), " ", null); }

    @Test
    void genderRequiredOnlyWhenTheNeighbourIsFreeOnTheSegment() {
        assertThatThrownBy(() -> service.block(user, org, trip.id, req(0, 2, new SeatBlockItem(1, null))))
                .isInstanceOf(BusinessRuleException.class)
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("SEAT_BLOCK_GENDER_REQUIRED");
        // neighbour 2 taken on an overlapping segment: optional
        live.add(ticket(2, 1, 2, Gender.FEMALE, BookingStatus.CONFIRMED));
        assertThat(service.block(user, org, trip.id, req(0, 2, new SeatBlockItem(1, null)))).hasSize(1);
        // both seats of a pair in one request: optional too
        assertThat(service.block(user, org, trip.id, req(0, 2, new SeatBlockItem(3, null), new SeatBlockItem(4, null)))).hasSize(2);
        assertThat(saved).allSatisfy(b -> assertThat(b.passengerName).isNull());
    }

    @Test
    void neighbourTakenOnAnotherSegmentStillCountsAsFree() {
        live.add(ticket(2, 1, 2, Gender.FEMALE, BookingStatus.CONFIRMED));
        assertThatThrownBy(() -> service.block(user, org, trip.id, req(0, 1, new SeatBlockItem(1, null))))
                .extracting(e -> ((BusinessRuleException) e).getRuleCode()).isEqualTo("SEAT_BLOCK_GENDER_REQUIRED");
    }

    @Test
    void seatTakenPerSegmentByTicketsHoldsAndBlocks() {
        live.add(ticket(5, 0, 1, Gender.MALE, BookingStatus.HELD));
        assertThatThrownBy(() -> service.block(user, org, trip.id, req(0, 2, new SeatBlockItem(5, Gender.MALE))))
                .isInstanceOf(ConflictException.class);
        // the other half of the route is free
        assertThat(service.block(user, org, trip.id, req(1, 2, new SeatBlockItem(5, Gender.MALE)))).hasSize(1);
        assertThatThrownBy(() -> service.block(user, org, trip.id, req(0, 2, new SeatBlockItem(5, Gender.MALE))))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void planShowsTheFourStatesAndReleaseFreesTheSeat() {
        live.add(ticket(1, 0, 2, Gender.FEMALE, BookingStatus.CONFIRMED));
        live.add(ticket(3, 0, 2, Gender.MALE, BookingStatus.HELD));
        List<SeatBlockResponse> made = service.block(user, org, trip.id, req(0, 2, new SeatBlockItem(5, Gender.MALE)));
        SeatPlan plan = service.plan(user, org, trip.id, null, null);
        assertThat(plan.seats().get(0).state()).isEqualTo(SeatPlanState.WAYLO_SOLD);
        assertThat(plan.seats().get(2).state()).isEqualTo(SeatPlanState.HELD);
        assertThat(plan.seats().get(4).state()).isEqualTo(SeatPlanState.COMPANY_SOLD);
        assertThat(plan.seats().get(4).blockId()).isEqualTo(made.get(0).id());
        assertThat(plan.seats().get(6).state()).isEqualTo(SeatPlanState.FREE);
        assertThat(plan.blocks()).hasSize(1);
        when(blocks.findById(made.get(0).id())).thenReturn(Optional.of(saved.get(0)));
        service.release(user, org, trip.id, made.get(0).id());
        assertThat(saved.get(0).releasedAt).isEqualTo(clock.instant());
        assertThat(service.plan(user, org, trip.id, null, null).seats().get(4).state()).isEqualTo(SeatPlanState.FREE);
    }

    @Test
    void otherCompaniesTripIsNotFound() {
        assertThatThrownBy(() -> service.block(user, UUID.randomUUID(), trip.id, req(0, 2, new SeatBlockItem(1, Gender.MALE))))
                .isInstanceOf(com.waylo.busservice.exception.ResourceNotFoundException.class);
    }

    @Test
    void pureRule() {
        assertThat(SeatBlockRules.genderRequired(SeatLayout.TWO_PLUS_TWO, 1, Set.of(), Set.of(1))).isTrue();
        assertThat(SeatBlockRules.genderRequired(SeatLayout.TWO_PLUS_TWO, 1, Set.of(2), Set.of(1))).isFalse();
        assertThat(SeatBlockRules.genderRequired(SeatLayout.TWO_PLUS_TWO, 1, Set.of(), Set.of(1, 2))).isFalse();
    }
}
