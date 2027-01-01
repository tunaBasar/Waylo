package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.BusDtos.ManifestRow;
import com.waylo.busservice.dto.BusDtos.TripManifest;
import com.waylo.busservice.exception.ForbiddenException;
import com.waylo.busservice.exception.ResourceNotFoundException;
import com.waylo.busservice.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** BUS-COMPLIANCE-CONTRACT.md section 7: carrier manifest content and row-level access. */
class ManifestServiceTest {

    private final AuthGateway auth = mock(AuthGateway.class);
    private final TripRepository trips = mock(TripRepository.class);
    private final TripStopRepository stops = mock(TripStopRepository.class);
    private final TerminalRepository terminals = mock(TerminalRepository.class);
    private final BookingRepository bookings = mock(BookingRepository.class);
    private final TicketRepository tickets = mock(TicketRepository.class);
    private final ManifestService service = new ManifestService(auth, trips, stops, terminals, bookings, tickets);

    private final UUID user = UUID.randomUUID();
    private final UUID orgId = UUID.randomUUID();
    private Trip trip;
    private Booking booking;

    @BeforeEach
    void setUp() {
        trip = new Trip();
        trip.id = UUID.randomUUID();
        trip.organizationId = orgId;
        trip.code = "AB-1";
        trip.status = TripStatus.PUBLISHED;
        trip.departureAt = Instant.parse("2027-02-02T19:00:00Z");
        when(trips.findById(trip.id)).thenReturn(Optional.of(trip));
        UUID t1 = UUID.randomUUID(), t2 = UUID.randomUUID();
        when(stops.findByTripIdOrderBySeq(trip.id)).thenReturn(List.of(stop(0, t1), stop(1, t2)));
        when(terminals.findAllById(any())).thenReturn(List.of(terminal(t1, "Ankara", "AŞTİ"), terminal(t2, "İstanbul", "Esenler")));
        booking = new Booking();
        booking.id = UUID.randomUUID();
        booking.organizationId = orgId;
        booking.tripId = trip.id;
        booking.fromSeq = 0;
        booking.toSeq = 1;
        booking.contactPhone = "+90 532 000 00 00";
        booking.contactEmail = "yolcu@example.com";
        booking.createdAt = Instant.parse("2027-02-01T10:00:00Z");
        when(bookings.findByTripIdAndStatusIn(eq(trip.id), any())).thenReturn(List.of(booking));
        when(auth.isBusManager(user, orgId)).thenReturn(true);
    }

    @Test
    void staffGetNoPriceAndOnlyTheLastFourDigits() {
        when(auth.isBusManager(user, orgId)).thenReturn(false);
        when(tickets.findByBookingIdIn(any())).thenReturn(List.of(ticket(7, BookingStatus.CONFIRMED, "10000000146", false)));

        ManifestRow r = service.manifest(user, orgId, trip.id).rows().get(0);

        assertThat(r.identityNumber()).isEqualTo("*******0146");
        assertThat(r.price()).isNull();
        assertThat(r.contactPhone()).isEqualTo("+90 532 000 00 00");
    }

    @Test
    void listsFullIdentityContactDisabilityAndCancelledTicketsSortedBySeat() {
        Ticket a = ticket(7, BookingStatus.CONFIRMED, "10000000146", true);
        Ticket b = ticket(3, BookingStatus.CANCELLED, "20000000218", false);
        Ticket held = ticket(9, BookingStatus.HELD, "30000000226", false);
        when(tickets.findByBookingIdIn(any())).thenReturn(List.of(a, b, held));

        TripManifest m = service.manifest(user, orgId, trip.id);

        assertThat(m.code()).isEqualTo("AB-1");
        assertThat(m.rows()).extracting(ManifestRow::seatNo).containsExactly(3, 7);
        ManifestRow r = m.rows().get(1);
        assertThat(r.identityNumber()).isEqualTo("10000000146");
        assertThat(r.disabled()).isTrue();
        assertThat(r.contactPhone()).isEqualTo("+90 532 000 00 00");
        assertThat(r.contactEmail()).isEqualTo("yolcu@example.com");
        assertThat(r.boardingStop()).isEqualTo("Ankara - AŞTİ");
        assertThat(r.alightingStop()).isEqualTo("İstanbul - Esenler");
        assertThat(r.bookedAt()).isEqualTo(booking.createdAt);
        assertThat(m.rows().get(0).status()).isEqualTo(BookingStatus.CANCELLED);
        verify(bookings).findByTripIdAndStatusIn(trip.id, ManifestService.LISTED);
    }

    @Test
    void tripOfAnotherCompanyIsNotFound() {
        trip.organizationId = UUID.randomUUID();
        assertThatThrownBy(() -> service.manifest(user, orgId, trip.id)).isInstanceOf(ResourceNotFoundException.class);
        verifyNoInteractions(tickets);
    }

    @Test
    void userWithoutBusManageIsRejectedBeforeAnyRead() {
        when(auth.requireBusDesk(user, orgId)).thenThrow(new ForbiddenException("no"));
        assertThatThrownBy(() -> service.manifest(user, orgId, trip.id)).isInstanceOf(ForbiddenException.class);
        verifyNoInteractions(trips, bookings, tickets);
    }

    @Test
    void emptyTripHasNoRows() {
        when(bookings.findByTripIdAndStatusIn(eq(trip.id), any())).thenReturn(List.of());
        assertThat(service.manifest(user, orgId, trip.id).rows()).isEmpty();
        verify(tickets, never()).findByBookingIdIn(any());
    }

    @Test
    void bareBlocksAreClosedSeatsNotPassengers() {
        when(bookings.findByTripIdAndStatusIn(eq(trip.id), any())).thenReturn(List.of());
        SeatBlock b = new SeatBlock();
        b.id = UUID.randomUUID();
        b.tripId = trip.id;
        b.seatNo = 7;
        b.fromSeq = 0;
        b.toSeq = 1;
        when(tickets.findActiveBlocks(trip.id)).thenReturn(List.of(b));
        var m = service.manifest(user, orgId, trip.id);
        assertThat(m.rows()).isEmpty();
        assertThat(m.closedSeats()).containsExactly(7);
    }

    @Test
    void seatsSoldByTheCompanyAreListedAsCompanySale() {
        when(bookings.findByTripIdAndStatusIn(eq(trip.id), any())).thenReturn(List.of());
        SeatBlock b = new SeatBlock();
        b.id = UUID.randomUUID();
        b.tripId = trip.id;
        b.seatNo = 12;
        b.fromSeq = 0;
        b.toSeq = 1;
        b.gender = Gender.FEMALE;
        when(tickets.findActiveBlocks(trip.id)).thenReturn(List.of(b));
        assertThat(service.manifest(user, orgId, trip.id).rows()).singleElement().satisfies(r -> {
            assertThat(r.companySale()).isTrue();
            assertThat(r.seatNo()).isEqualTo(12);
            assertThat(r.identityNumber()).isNull();
            assertThat(r.price()).isNull();
            assertThat(r.age()).isNull();
        });
    }

    private Ticket ticket(int seat, BookingStatus status, String identity, boolean disabled) {
        Ticket t = new Ticket();
        t.id = UUID.randomUUID();
        t.bookingId = booking.id;
        t.tripId = trip.id;
        t.seatNo = seat;
        t.passengerName = "Yolcu " + seat;
        t.gender = Gender.FEMALE;
        t.identityType = "TCKN";
        t.identityNumber = identity;
        t.nationality = "TR";
        t.disabled = disabled;
        t.price = new BigDecimal("500.00");
        t.status = status;
        return t;
    }

    private static TripStop stop(int seq, UUID terminalId) {
        TripStop s = new TripStop();
        s.id = UUID.randomUUID();
        s.seq = seq;
        s.terminalId = terminalId;
        return s;
    }

    private static Terminal terminal(UUID id, String city, String name) {
        Terminal t = new Terminal();
        t.id = id;
        t.city = city;
        t.name = name;
        return t;
    }
}
