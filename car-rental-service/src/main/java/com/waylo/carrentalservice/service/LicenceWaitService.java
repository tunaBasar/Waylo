package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.DriverLicence;
import com.waylo.carrentalservice.domain.Rental;
import com.waylo.carrentalservice.event.CarLicenceDeadlineEvent;
import com.waylo.carrentalservice.event.OutboxWriter;
import com.waylo.carrentalservice.event.PartnerDecisionEvent;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import com.waylo.carrentalservice.repository.PendingLicenceRentals;
import com.waylo.carrentalservice.repository.RentalRepository;
import com.waylo.carrentalservice.rules.LicenceRules;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;

/**
 * DECISIONS-3112 2.2 and 2.3: rentals ordered while the licence was PENDING. The approval checks each one again with the
 * approved data and writes the snapshot (or cancels it when the data fails the rental rules); at the deadline (pickup
 * minus 24 h) the job cancels it. A cancel writes the car-rental-events outbox row package-booking refunds from, and the
 * company mail, in the same transaction. Approval and job race on {@link PendingLicenceRentals}: exactly one wins.
 */
@Service
public class LicenceWaitService {

    public static final String DEADLINE = "LICENCE_DEADLINE";
    public static final String CHECK_FAILED = "LICENCE_CHECK_FAILED";
    private static final Logger log = LoggerFactory.getLogger(LicenceWaitService.class);
    private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm").withZone(CarSettings.ZONE);

    private final RentalRepository rentals;
    private final PendingLicenceRentals pending;
    private final OutboxWriter outbox;
    private final Clock clock;

    public LicenceWaitService(RentalRepository rentals, PendingLicenceRentals pending, OutboxWriter outbox, Clock clock) {
        this.rentals = rentals;
        this.pending = pending;
        this.outbox = outbox;
        this.clock = clock;
    }

    /** Waiting rentals of the customer, nearest deadline first (licence screen warning, rejection mail). */
    @Transactional(readOnly = true)
    public List<Rental> waiting(UUID customerId) {
        return rentals.findWaitingForLicence(customerId);
    }

    /** Count and nearest deadline of the waiting rentals of many customers, one query (the admin licence list). */
    public record Waiting(int count, java.time.Instant nearestDeadline) { }

    public java.util.Map<UUID, Waiting> waitingOf(java.util.Collection<UUID> customerIds) {
        java.util.Map<UUID, Waiting> out = new java.util.HashMap<>();
        if (customerIds.isEmpty()) return out;
        for (Object[] row : rentals.waitingForLicenceOf(customerIds)) {
            out.put((UUID) row[0], new Waiting(((Number) row[1]).intValue(), (java.time.Instant) row[2]));
        }
        return out;
    }

    /** Called inside the approval transaction with the approved record (class already B or BE). */
    @Transactional
    public void onApproved(DriverLicence l) {
        for (Rental r : rentals.findWaitingForLicence(l.userId)) {
            LocalDate pickupDate = r.pickupAt.atZone(CarSettings.ZONE).toLocalDate();
            LocalDate returnDate = r.returnAt.atZone(CarSettings.ZONE).toLocalDate();
            try {
                LicenceRules.checkData(l, false, r.minLicenseYears == null ? 0 : r.minLicenseYears,
                        r.minDriverAge == null ? 18 : r.minDriverAge, pickupDate, returnDate);
            } catch (BusinessRuleException failed) {
                log.info("Rental {} fails the approved licence ({}), cancelling", r.id, failed.getRuleCode());
                if (pending.cancel(r.id, CHECK_FAILED, null)) cancelled(r, CHECK_FAILED);
                continue;
            }
            pending.approve(r.id, LicenceRules.fullYears(l.birthDate, pickupDate), l.licenceClass, l.expiryDate,
                    l.reviewedAt, l.fullName);
        }
    }

    /** Ids the job looks at; each is cancelled in its own transaction by {@link #cancelAtDeadline}. */
    @Transactional(readOnly = true)
    public List<UUID> overdue() {
        return rentals.findLicenceOverdue(clock.instant());
    }

    /** True when this call cancelled the rental; false when an approval or another run came first. Idempotent. */
    @Transactional
    public boolean cancelAtDeadline(UUID rentalId) {
        Instant now = clock.instant();
        Rental r = rentals.findById(rentalId).orElse(null);
        if (r == null || !pending.cancel(rentalId, DEADLINE, now)) return false;
        cancelled(r, DEADLINE);
        return true;
    }

    private void cancelled(Rental r, String reason) {
        new CarLicenceDeadlineEvent(reason, r.id, r.organizationId, r.customerId, r.orderCorrelationId, r.pickupAt)
                .writeTo(outbox);
        if (r.status != com.waylo.carrentalservice.domain.RentalStatus.CONFIRMED) return; // unpaid hold: nothing sold yet
        String why = DEADLINE.equals(reason)
                ? "Müşterinin ehliyeti teslimden 24 saat öncesine kadar onaylanmadı."
                : "Müşterinin onaylanan ehliyeti bu kiralamanın koşullarını karşılamıyor.";
        new PartnerDecisionEvent(r.organizationId, "RENTAL", "teslim " + WHEN.format(r.pickupAt), "CANCELLED", why,
                "/partner/car/rentals").writeTo(outbox);
    }
}
