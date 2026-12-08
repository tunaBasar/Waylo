package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.CancellationPolicy;
import com.waylo.paymentservice.dto.CancellationDtos.PolicyRequest;
import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

/** BUS-COMPLIANCE-CONTRACT.md section 5.1-5.3: 12 h full refund, then open ticket until departure, then nothing. */
class EscrowBusOutcomeTest {

    // departure 20:00 Istanbul = 17:00Z; deadline 12 h earlier = 05:00Z (08:00 Istanbul)
    private static final Instant DEPARTURE = Instant.parse("2027-03-10T17:00:00Z");
    private static final PolicyRequest BUS = new PolicyRequest(CancellationPolicy.FREE_UNTIL, 12, DEPARTURE);

    @Test
    void exactlyTwelveHoursBeforeIsStillAFullRefund() {
        assertThat(EscrowService.busOutcome(BUS, Instant.parse("2027-03-10T05:00:00Z"))).isEqualTo(EscrowService.BusOutcome.REFUND);
    }

    @Test
    void oneSecondLaterIsAnOpenTicket() {
        assertThat(EscrowService.busOutcome(BUS, Instant.parse("2027-03-10T05:00:01Z"))).isEqualTo(EscrowService.BusOutcome.OPEN_TICKET);
        assertThat(EscrowService.busOutcome(BUS, Instant.parse("2027-03-10T16:59:59Z"))).isEqualTo(EscrowService.BusOutcome.OPEN_TICKET);
    }

    @Test
    void fromDepartureOnNothingIsCancellable() {
        assertThat(EscrowService.busOutcome(BUS, DEPARTURE)).isEqualTo(EscrowService.BusOutcome.DEPARTED);
    }

    @Test
    void companyCancelledTripRefundsUntilDeparture() {
        PolicyRequest companyCancel = new PolicyRequest(CancellationPolicy.FREE_CANCELLATION, null, DEPARTURE);
        assertThat(EscrowService.busOutcome(companyCancel, Instant.parse("2027-03-10T16:00:00Z"))).isEqualTo(EscrowService.BusOutcome.REFUND);
    }
}
