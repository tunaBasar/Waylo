package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.domain.DriverLicence;
import com.waylo.carrentalservice.domain.LicenceStatus;
import com.waylo.carrentalservice.domain.Rental;
import com.waylo.carrentalservice.domain.RentalStatus;
import com.waylo.carrentalservice.event.CarLicenceDeadlineEvent;
import com.waylo.carrentalservice.event.OutboxWriter;
import com.waylo.carrentalservice.event.PartnerDecisionEvent;
import com.waylo.carrentalservice.repository.PendingLicenceRentals;
import com.waylo.carrentalservice.repository.RentalRepository;
import org.junit.jupiter.api.Test;

import java.time.*;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** DECISIONS-3112 2.2 and 2.3 around {@link PendingLicenceRentals} (the race itself: PendingLicenceRentalsRaceIntegrationTest). */
class LicenceWaitServiceTest {

    private final RentalRepository rentals = mock(RentalRepository.class);
    private final PendingLicenceRentals pending = mock(PendingLicenceRentals.class);
    private final OutboxWriter outbox = mock(OutboxWriter.class);
    private final Clock clock = Clock.fixed(Instant.parse("2027-02-09T07:00:00Z"), ZoneOffset.UTC);
    private final LicenceWaitService service = new LicenceWaitService(rentals, pending, outbox, clock);
    private final UUID user = UUID.randomUUID();

    private Rental waiting(int minYears) {
        Rental r = new Rental();
        r.id = UUID.randomUUID();
        r.organizationId = UUID.randomUUID();
        r.customerId = user;
        r.pickupAt = Instant.parse("2027-02-10T07:00:00Z");
        r.returnAt = Instant.parse("2027-02-12T07:00:00Z");
        r.status = RentalStatus.CONFIRMED;
        r.licencePending = true;
        r.licenceDeadlineAt = Instant.parse("2027-02-09T07:00:00Z");
        r.minLicenseYears = minYears;
        r.minDriverAge = 21;
        r.orderCorrelationId = "order-1";
        return r;
    }

    private DriverLicence approved() {
        DriverLicence l = new DriverLicence();
        l.userId = user;
        l.status = LicenceStatus.APPROVED;
        l.licenceClass = "BE";
        l.fullName = "Ayşe Demir";
        l.birthDate = LocalDate.of(1990, 2, 10);
        l.issueDate = LocalDate.of(2020, 1, 1);
        l.expiryDate = LocalDate.of(2035, 1, 1);
        l.reviewedAt = Instant.parse("2027-02-05T10:00:00Z");
        return l;
    }

    @Test
    void approval_writesTheApprovedSnapshot_ageAtPickup() {
        Rental r = waiting(2);
        when(rentals.findWaitingForLicence(user)).thenReturn(List.of(r));
        service.onApproved(approved());
        verify(pending).approve(r.id, 37, "BE", LocalDate.of(2035, 1, 1), Instant.parse("2027-02-05T10:00:00Z"), "Ayşe Demir");
        verify(pending, never()).cancel(any(), any(), any());
        verifyNoInteractions(outbox);
    }

    @Test
    void approval_whoseDataFailsTheRental_cancelsAtOnceWithEvents() {
        Rental r = waiting(10); // licence is 7 years old
        when(rentals.findWaitingForLicence(user)).thenReturn(List.of(r));
        when(pending.cancel(r.id, LicenceWaitService.CHECK_FAILED, null)).thenReturn(true);
        service.onApproved(approved());
        verify(pending, never()).approve(any(), anyInt(), any(), any(), any(), any());
        verify(outbox).write(eq("RENTAL"), eq(r.id.toString()), eq("car-rental-events"), eq(r.id.toString()),
                argThat(e -> e instanceof CarLicenceDeadlineEvent d && "LICENCE_CHECK_FAILED".equals(d.getReason())
                        && "order-1".equals(d.getOrderCorrelationId())));
        verify(outbox).write(eq("ORGANIZATION"), any(), eq("partner-events"), any(),
                argThat(e -> e instanceof PartnerDecisionEvent p && "RENTAL".equals(p.getSubjectType())
                        && "CANCELLED".equals(p.getDecision())));
    }

    @Test
    void deadline_winner_writesRefundEventAndCompanyMail() {
        Rental r = waiting(0);
        when(rentals.findById(r.id)).thenReturn(Optional.of(r));
        when(pending.cancel(r.id, LicenceWaitService.DEADLINE, clock.instant())).thenReturn(true);
        assertThat(service.cancelAtDeadline(r.id)).isTrue();
        verify(outbox).write(eq("RENTAL"), any(), eq("car-rental-events"), any(),
                argThat(e -> e instanceof CarLicenceDeadlineEvent d && "LICENCE_DEADLINE".equals(d.getReason())));
        verify(outbox).write(eq("ORGANIZATION"), any(), eq("partner-events"), any(), any(PartnerDecisionEvent.class));
    }

    @Test
    void deadline_loser_writesNothing() {
        Rental r = waiting(0);
        when(rentals.findById(r.id)).thenReturn(Optional.of(r));
        when(pending.cancel(any(), any(), any())).thenReturn(false);
        assertThat(service.cancelAtDeadline(r.id)).isFalse();
        verifyNoInteractions(outbox);
    }

    @Test
    void deadline_unpaidHold_onlyTheRentalEvent_noCompanyMail() {
        Rental r = waiting(0);
        r.status = RentalStatus.HELD;
        when(rentals.findById(r.id)).thenReturn(Optional.of(r));
        when(pending.cancel(any(), any(), any())).thenReturn(true);
        service.cancelAtDeadline(r.id);
        verify(outbox, times(1)).write(any(), any(), any(), any(), any());
    }
}
