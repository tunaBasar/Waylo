package com.waylo.packagebookingservice.tour;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * D147 (01.01.2027): the guide ticks "Geldi" and "Gelmedi" per participant on the departure's list, like the bus boarding
 * (D126). Staff and owner of the agency (TOUR_DESK); open from 12 hours before to 12 hours after the departure time
 * (24 hours around it); setting one state clears the other, setting it again clears it. Information only: nothing in
 * money, refunds, earnings or loyalty reads it.
 */
@Service
public class TourAttendanceService {

    static final Duration HALF_WINDOW = Duration.ofHours(12);

    public record Row(UUID holdId, int passengerIndex, String name, String state, Instant markedAt) { }
    public record Sheet(boolean open, Instant opensAt, Instant closesAt, int total, int arrived, int noShow, List<Row> rows) { }

    private final TourService tours;
    private final TourHoldRepository holds;
    private final TourAttendanceRepository attendance;
    private final Clock clock;

    public TourAttendanceService(TourService tours, TourHoldRepository holds, TourAttendanceRepository attendance, Clock clock) {
        this.tours = tours;
        this.holds = holds;
        this.attendance = attendance;
        this.clock = clock;
    }

    static Instant startOf(TourDeparture d) {
        return d.startDate.atTime(d.startTime).atZone(TourService.ISTANBUL).toInstant();
    }

    static boolean isOpen(TourDeparture d, Instant now) {
        Instant start = startOf(d);
        return !now.isBefore(start.minus(HALF_WINDOW)) && !now.isAfter(start.plus(HALF_WINDOW));
    }

    @Transactional(readOnly = true)
    public Sheet sheet(UUID userId, UUID orgId, UUID tourId, UUID departureId) {
        tours.requireTourDesk(userId, orgId);
        tours.ownedBy(orgId, tourId);
        TourDeparture d = tours.departureOf(tourId, departureId);
        List<TourHold> confirmed = holds.findByDepartureIdAndStatusIn(departureId, List.of(TourHold.Status.CONFIRMED));
        Map<String, TourAttendance> marks = confirmed.isEmpty() ? Map.of()
                : attendance.findByHoldIdIn(confirmed.stream().map(h -> h.id).toList()).stream()
                .collect(Collectors.toMap(a -> a.holdId + "/" + a.passengerIndex, Function.identity(), (a, b) -> a));
        List<Row> rows = new ArrayList<>();
        int arrived = 0, noShow = 0;
        for (TourHold h : confirmed) {
            List<Map<String, Object>> people = TourHoldService.passengers(h.passengersJson);
            for (int i = 0; i < people.size(); i++) {
                TourAttendance a = marks.get(h.id + "/" + i);
                if (a != null && a.state == TourAttendance.State.ARRIVED) arrived++;
                if (a != null && a.state == TourAttendance.State.NO_SHOW) noShow++;
                rows.add(new Row(h.id, i, String.valueOf(people.get(i).get("name")), a == null ? null : a.state.name(), a == null ? null : a.markedAt));
            }
        }
        Instant start = startOf(d);
        return new Sheet(isOpen(d, clock.instant()), start.minus(HALF_WINDOW), start.plus(HALF_WINDOW), rows.size(), arrived, noShow, rows);
    }

    /** state ARRIVED or NO_SHOW sets it (the other is cleared); null or the state already set clears the row. */
    @Transactional
    public Sheet mark(UUID userId, UUID orgId, UUID tourId, UUID departureId, UUID holdId, int passengerIndex, String state) {
        tours.requireTourDesk(userId, orgId);
        tours.ownedBy(orgId, tourId);
        TourDeparture d = tours.departureOf(tourId, departureId);
        if (!isOpen(d, clock.instant())) {
            throw new TourException(422, "ATTENDANCE_CLOSED", "Attendance is open from 12 hours before to 12 hours after the departure");
        }
        TourHold h = holds.findById(holdId).filter(x -> x.departureId.equals(departureId) && x.status == TourHold.Status.CONFIRMED)
                .orElseThrow(() -> new TourException(404, "PARTICIPANT_NOT_FOUND", "Participant not found"));
        if (passengerIndex < 0 || passengerIndex >= TourHoldService.passengers(h.passengersJson).size()) {
            throw new TourException(404, "PARTICIPANT_NOT_FOUND", "Participant not found");
        }
        TourAttendance.State want = state == null || state.isBlank() ? null : parse(state);
        TourAttendance cur = attendance.findByHoldIdAndPassengerIndex(holdId, passengerIndex).orElse(null);
        if (want == null || (cur != null && cur.state == want)) {
            if (cur != null) attendance.delete(cur);
        } else {
            TourAttendance a = cur != null ? cur : new TourAttendance();
            if (a.id == null) { a.id = UUID.randomUUID(); a.holdId = holdId; a.passengerIndex = passengerIndex; a.organizationId = orgId; }
            a.state = want;
            a.markedBy = userId;
            a.markedAt = clock.instant();
            attendance.save(a);
        }
        attendance.flush();
        return sheet(userId, orgId, tourId, departureId);
    }

    private static TourAttendance.State parse(String s) {
        try {
            return TourAttendance.State.valueOf(s.trim().toUpperCase(java.util.Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw TourException.invalid("state", "state must be ARRIVED, NO_SHOW or empty");
        }
    }
}
