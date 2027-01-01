package com.waylo.packagebookingservice.tour;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** D147: window of 24 hours around the departure, ARRIVED / NO_SHOW / clear, counts. */
class TourAttendanceServiceTest {

    private final TourService tours = mock(TourService.class);
    private final TourHoldRepository holds = mock(TourHoldRepository.class);
    private final TourAttendanceRepository marks = mock(TourAttendanceRepository.class);
    private final List<TourAttendance> store = new ArrayList<>();
    private final UUID user = UUID.randomUUID(), org = UUID.randomUUID(), tour = UUID.randomUUID();
    private final TourDeparture dep = new TourDeparture();
    private final TourHold hold = new TourHold();

    @BeforeEach
    void setUp() {
        dep.id = UUID.randomUUID(); dep.tourId = tour; dep.startDate = LocalDate.of(2027, 1, 10); dep.startTime = LocalTime.of(9, 0);
        hold.id = UUID.randomUUID(); hold.departureId = dep.id; hold.status = TourHold.Status.CONFIRMED;
        hold.passengersJson = "[{\"name\":\"Ayşe Yılmaz\",\"age\":40},{\"name\":\"Efe Yılmaz\",\"age\":12}]";
        when(tours.departureOf(tour, dep.id)).thenReturn(dep);
        when(holds.findByDepartureIdAndStatusIn(any(), any())).thenReturn(List.of(hold));
        when(holds.findById(hold.id)).thenReturn(Optional.of(hold));
        when(marks.findByHoldIdIn(any())).thenAnswer(inv -> List.copyOf(store));
        when(marks.findByHoldIdAndPassengerIndex(any(), anyInt())).thenAnswer(inv -> store.stream()
                .filter(a -> a.holdId.equals(inv.getArgument(0)) && a.passengerIndex == (int) inv.getArgument(1)).findFirst());
        when(marks.save(any())).thenAnswer(inv -> { TourAttendance a = inv.getArgument(0); if (!store.contains(a)) store.add(a); return a; });
        doAnswer(inv -> { store.remove((TourAttendance) inv.getArgument(0)); return null; }).when(marks).delete(any());
    }

    private TourAttendanceService at(String isoUtc) {
        return new TourAttendanceService(tours, holds, marks, Clock.fixed(Instant.parse(isoUtc), ZoneOffset.UTC));
    }

    @Test
    void marksCountsAndClears() {
        TourAttendanceService s = at("2027-01-10T05:30:00Z"); // 08:30 Istanbul, half an hour before the departure
        var sheet = s.mark(user, org, tour, dep.id, hold.id, 0, "ARRIVED");
        assertThat(sheet.open()).isTrue();
        assertThat(sheet.arrived()).isEqualTo(1);
        assertThat(sheet.total()).isEqualTo(2);
        sheet = s.mark(user, org, tour, dep.id, hold.id, 1, "NO_SHOW");
        assertThat(sheet.noShow()).isEqualTo(1);
        sheet = s.mark(user, org, tour, dep.id, hold.id, 0, "NO_SHOW"); // the other state replaces
        assertThat(sheet.arrived()).isZero();
        assertThat(sheet.noShow()).isEqualTo(2);
        sheet = s.mark(user, org, tour, dep.id, hold.id, 0, "NO_SHOW"); // the same state again clears
        assertThat(sheet.noShow()).isEqualTo(1);
        assertThat(sheet.rows().get(0).state()).isNull();
    }

    @Test
    void closedOutsideTwentyFourHoursAroundTheDeparture() {
        assertThatThrownBy(() -> at("2027-01-09T17:00:00Z").mark(user, org, tour, dep.id, hold.id, 0, "ARRIVED")) // 13 h before
                .isInstanceOfSatisfying(TourException.class, e -> assertThat(e.getMessage()).contains("12 hours"));
        assertThat(at("2027-01-10T18:30:00Z").sheet(user, org, tour, dep.id).open()).isFalse(); // 12.5 h after
        assertThat(at("2027-01-10T17:30:00Z").sheet(user, org, tour, dep.id).open()).isTrue();
    }

    @Test
    void anUnknownParticipantIsNotFound() {
        assertThatThrownBy(() -> at("2027-01-10T05:30:00Z").mark(user, org, tour, dep.id, hold.id, 5, "ARRIVED"))
                .isInstanceOf(TourException.class);
    }
}
