package com.waylo.carrentalservice.repository;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * DECISIONS-3112 2.2 and 2.3: the two ways a rental waiting for its licence ends, as single conditional UPDATEs. Both
 * require {@code licence_pending} and a live status in the WHERE clause, so PostgreSQL's row lock lets exactly one of an
 * approval and the deadline job win (the loser re-reads the row after the winner commits and updates 0 rows).
 * Both bump the JPA version so a stale entity in another transaction fails instead of overwriting.
 */
@Component
public class PendingLicenceRentals {

    private final JdbcTemplate jdbc;

    public PendingLicenceRentals(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Writes the approved licence snapshot. True when this call ended the wait. */
    public boolean approve(UUID rentalId, int driverAge, String licenceClass, LocalDate expiryDate, Instant verifiedAt,
                           String fullName) {
        return jdbc.update("UPDATE rentals SET licence_pending = false, driver_age = ?, licence_class = ?, "
                        + "licence_expiry_date = ?, licence_verified_at = ?, licence_full_name = ?, version = version + 1, "
                        + "updated_at = now() WHERE id = ? AND licence_pending AND status IN ('HELD', 'CONFIRMED')",
                driverAge, licenceClass, expiryDate, Timestamp.from(verifiedAt), fullName, rentalId) == 1;
    }

    /**
     * Cancels a paid (CONFIRMED) rental (vehicle free again). A HELD rental is never cancelled here: its payment may be
     * running, and a cancel then would fail the confirm. It is cancelled on the first run after it is confirmed, so the
     * refund always takes the one path of a paid item (full refund to every payer), and an unpaid hold just expires.
     * Cancels the rental (vehicle free again). {@code deadlineReached} non-null additionally requires the deadline to be
     * at or before that time (the job); null cancels at once (approved data fails the rental rules). True when this call won.
     */
    public boolean cancel(UUID rentalId, String reason, Instant deadlineReached) {
        if (deadlineReached == null) {
            return jdbc.update("UPDATE rentals SET licence_pending = false, status = 'CANCELLED', cancel_reason = ?, "
                            + "version = version + 1, updated_at = now() "
                            + "WHERE id = ? AND licence_pending AND status = 'CONFIRMED'",
                    reason, rentalId) == 1;
        }
        return jdbc.update("UPDATE rentals SET licence_pending = false, status = 'CANCELLED', cancel_reason = ?, "
                        + "version = version + 1, updated_at = now() WHERE id = ? AND licence_pending "
                        + "AND status = 'CONFIRMED' AND licence_deadline_at <= ?",
                reason, rentalId, Timestamp.from(deadlineReached)) == 1;
    }
}
