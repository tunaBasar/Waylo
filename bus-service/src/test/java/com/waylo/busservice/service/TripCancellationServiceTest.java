package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.client.OrderClient;
import com.waylo.busservice.client.OrgInfo;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.exception.BusinessRuleException;
import com.waylo.busservice.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** BUS-COMPLIANCE-CONTRACT.md section 5.4: company cancels a trip with sold tickets, every ticket refunded. */
class TripCancellationServiceTest {

    private final AuthGateway auth = mock(AuthGateway.class);
    private final BusService busService = mock(BusService.class);
    private final TripRepository trips = mock(TripRepository.class);
    private final TripStopRepository stops = mock(TripStopRepository.class);
    private final BusRepository buses = mock(BusRepository.class);
    private final BookingRepository bookings = mock(BookingRepository.class);
    private final TicketRepository tickets = mock(TicketRepository.class);
    private final OrderClient orders = mock(OrderClient.class);
    private final TripCancellationService service = new TripCancellationService(auth, busService, trips, stops, buses,
            bookings, tickets, orders);

    private final UUID user = UUID.randomUUID();
    private final UUID orgId = UUID.randomUUID();
    private Trip trip;

    @BeforeEach
    void setUp() {
        trip = new Trip();
        trip.id = UUID.randomUUID();
        trip.organizationId = orgId;
        trip.busId = UUID.randomUUID();
        trip.status = TripStatus.PUBLISHED;
        trip.departureAt = Instant.now().plus(3, ChronoUnit.DAYS);
        when(auth.requireBusManager(user, orgId)).thenReturn(new OrgInfo(orgId, "Acme Turizm", "ACTIVE", "BUS", "COMPANY"));
        when(trips.lockById(trip.id)).thenReturn(Optional.of(trip));
        when(buses.findById(trip.busId)).thenReturn(Optional.of(new Bus()));
        when(stops.findByTripIdOrderBySeq(trip.id)).thenReturn(List.of());
    }

    @Test
    void messageNamesTheCompanyAndTheIstanbulBoardingTime() {
        assertThat(TripCancellationService.message("Acme Turizm", Instant.parse("2027-03-10T17:30:00Z")))
                .isEqualTo("Acme Turizm 10.03.2027 20:30 seferini iptal etti, ödemeniz iade edildi.");
    }

    @Test
    void theCompanysReasonGoesToThePassengersOnItsOwnLine() {
        assertThat(TripCancellationService.message("Acme Turizm", Instant.parse("2027-03-10T17:30:00Z"), "  Araç \n arızası "))
                .isEqualTo("Acme Turizm 10.03.2027 20:30 seferini iptal etti, ödemeniz iade edildi.\nFirmanın açıklaması: Araç arızası");
        assertThat(TripCancellationService.message("Acme Turizm", Instant.parse("2027-03-10T17:30:00Z"), " "))
                .doesNotContain("Firmanın açıklaması");
    }

    @Test
    void withoutSoldTicketsTheOldPathIsUsed() {
        when(bookings.findByTripIdAndStatusIn(eq(trip.id), eq(List.of(BookingStatus.CONFIRMED)))).thenReturn(List.of());
        service.cancel(user, orgId, trip.id, null);
        verify(busService).cancelTrip(user, orgId, trip.id);
        verifyNoInteractions(orders);
    }

    @Test
    void soldTicketsNeedAReason() {
        when(bookings.findByTripIdAndStatusIn(eq(trip.id), eq(List.of(BookingStatus.CONFIRMED)))).thenReturn(List.of(booking("o1")));
        assertThatThrownBy(() -> service.cancel(user, orgId, trip.id, " ")).isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("reason");
        assertThat(trip.status).isEqualTo(TripStatus.PUBLISHED);
    }

    @Test
    void everyPaidOrderIsRefundedOnceWithAllItsHoldsAndTicketsAreCancelled() {
        UUID order = UUID.randomUUID();
        Booking a = booking(order.toString()), b = booking(order.toString()), c = booking(UUID.randomUUID().toString());
        when(bookings.findByTripIdAndStatusIn(eq(trip.id), eq(List.of(BookingStatus.CONFIRMED)))).thenReturn(List.of(a, b, c));
        when(bookings.findByTripIdAndStatusIn(eq(trip.id), eq(List.of(BookingStatus.HELD, BookingStatus.CONFIRMED)))).thenReturn(List.of(a, b, c));
        Ticket t = new Ticket();
        t.status = BookingStatus.CONFIRMED;
        when(tickets.findByBookingId(any())).thenReturn(List.of(t));

        service.cancel(user, orgId, trip.id, "Araç arızası");

        assertThat(trip.status).isEqualTo(TripStatus.CANCELLED);
        assertThat(a.status).isEqualTo(BookingStatus.CANCELLED);
        assertThat(t.status).isEqualTo(BookingStatus.CANCELLED);
        ArgumentCaptor<OrderClient.CarrierCancel> req = ArgumentCaptor.forClass(OrderClient.CarrierCancel.class);
        verify(orders).busCarrierCancel(eq(order), req.capture());
        assertThat(req.getValue().busHoldIds()).containsExactly(a.id, b.id);
        assertThat(req.getValue().message()).startsWith("Acme Turizm ")
                .endsWith(" seferini iptal etti, ödemeniz iade edildi.\nFirmanın açıklaması: Araç arızası");
        verify(orders, times(2)).busCarrierCancel(any(), any());
    }

    private Booking booking(String orderId) {
        Booking b = new Booking();
        b.id = UUID.randomUUID();
        b.organizationId = orgId;
        b.tripId = trip.id;
        b.status = BookingStatus.CONFIRMED;
        b.orderCorrelationId = orderId;
        return b;
    }
}
