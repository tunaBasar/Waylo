package com.waylo.carrentalservice.repository;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * DECISIONS-3112 2.3: an approval and the deadline job on the same waiting rental at the same moment, on a real
 * PostgreSQL with the Flyway schema and the waylo_app role. Exactly one of them wins, in both orders and in free races.
 */
@Testcontainers
class PendingLicenceRentalsRaceIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static JdbcTemplate jdbc;
    static TransactionTemplate tx;
    static PendingLicenceRentals pending;
    static UUID org = UUID.randomUUID();
    static UUID branch = UUID.randomUUID();
    static UUID vehicle = UUID.randomUUID();
    static final Instant DEADLINE = Instant.parse("2027-02-09T07:00:00Z");

    @BeforeAll
    static void migrate() {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        DriverManagerDataSource ds = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        jdbc = new JdbcTemplate(ds);
        tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
        pending = new PendingLicenceRentals(jdbc);
        jdbc.update("INSERT INTO branches (id, organization_id, name, city, address, open_time, close_time) "
                + "VALUES (?, ?, 'Merkez', 'İstanbul', 'Adres', '08:00', '20:00')", branch, org);
        jdbc.update("INSERT INTO vehicles (id, organization_id, home_branch_id, plate_number, brand, model, year, category, "
                + "transmission, fuel_type, seat_count) VALUES (?, ?, ?, '34ABC01', 'Fiat', 'Egea', 2024, 'ECONOMY', "
                + "'MANUAL', 'PETROL', 5)", vehicle, org, branch);
    }

    private static UUID waitingRental() {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO rentals (id, organization_id, customer_id, vehicle_id, pickup_branch_id, return_branch_id, "
                + "category, transmission, pickup_at, return_at, chargeable_days, daily_rate, one_way_fee, total_amount, "
                + "currency, deposit_amount, driver_age, status, hold_expires_at, idempotency_key, licence_pending, "
                + "licence_deadline_at, min_license_years, min_driver_age) VALUES (?, ?, ?, ?, ?, ?, 'ECONOMY', 'MANUAL', "
                + "?, ?, 1, 100, 0, 100, 'TRY', 500, 30, 'CONFIRMED', now(), ?, true, ?, 0, 18)",
                id, org, UUID.randomUUID(), vehicle, branch, branch,
                java.sql.Timestamp.from(DEADLINE.plusSeconds(86400)), java.sql.Timestamp.from(DEADLINE.plusSeconds(2 * 86400)),
                id.toString(), java.sql.Timestamp.from(DEADLINE));
        return id;
    }

    private static boolean asApp(Supplier<Boolean> work) {
        return Boolean.TRUE.equals(tx.execute(s -> {
            jdbc.execute("SET LOCAL ROLE waylo_app");
            return work.get();
        }));
    }

    private static boolean approve(UUID id) {
        return pending.approve(id, 30, "B", LocalDate.of(2035, 1, 1), Instant.parse("2027-02-05T10:00:00Z"), "Ayşe Demir");
    }

    private static boolean cancel(UUID id) {
        return pending.cancel(id, "LICENCE_DEADLINE", DEADLINE);
    }

    private static Map<String, Object> row(UUID id) {
        return jdbc.queryForMap("SELECT status, licence_pending, licence_class, cancel_reason, version FROM rentals WHERE id = ?", id);
    }

    /** First runs its UPDATE and holds the row lock; second starts, blocks on the lock, and runs after first commits. */
    private static boolean[] ordered(UUID id, Supplier<Boolean> first, Supplier<Boolean> second) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch firstUpdated = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        try {
            Future<Boolean> a = pool.submit(() -> asApp(() -> {
                boolean won = first.get();
                firstUpdated.countDown();
                try { release.await(10, TimeUnit.SECONDS); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                return won;
            }));
            assertThat(firstUpdated.await(10, TimeUnit.SECONDS)).isTrue();
            Future<Boolean> b = pool.submit(() -> asApp(second));
            Thread.sleep(300); // b is now waiting for a's row lock
            assertThat(b.isDone()).isFalse();
            release.countDown();
            return new boolean[] {a.get(10, TimeUnit.SECONDS), b.get(10, TimeUnit.SECONDS)};
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void approvalFirst_deadlineJobLoses_rentalKeepsApprovedSnapshot() throws Exception {
        UUID id = waitingRental();
        boolean[] won = ordered(id, () -> approve(id), () -> cancel(id));
        assertThat(won).containsExactly(true, false);
        Map<String, Object> r = row(id);
        assertThat(r.get("status")).isEqualTo("CONFIRMED");
        assertThat(r.get("licence_pending")).isEqualTo(false);
        assertThat(r.get("licence_class")).isEqualTo("B");
        assertThat(r.get("cancel_reason")).isNull();
    }

    @Test
    void deadlineFirst_approvalLoses_rentalStaysCancelledWithoutSnapshot() throws Exception {
        UUID id = waitingRental();
        boolean[] won = ordered(id, () -> cancel(id), () -> approve(id));
        assertThat(won).containsExactly(true, false);
        Map<String, Object> r = row(id);
        assertThat(r.get("status")).isEqualTo("CANCELLED");
        assertThat(r.get("cancel_reason")).isEqualTo("LICENCE_DEADLINE");
        assertThat(r.get("licence_class")).isNull();
    }

    @Test
    void freeRaces_exactlyOneWinsEveryTime() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int i = 0; i < 25; i++) {
                UUID id = waitingRental();
                CyclicBarrier start = new CyclicBarrier(2);
                Future<Boolean> a = pool.submit(() -> { start.await(); return asApp(() -> approve(id)); });
                Future<Boolean> b = pool.submit(() -> { start.await(); return asApp(() -> cancel(id)); });
                boolean approved = a.get(10, TimeUnit.SECONDS);
                boolean cancelled = b.get(10, TimeUnit.SECONDS);
                assertThat(approved ^ cancelled).as("exactly one wins, run %d", i).isTrue();
                assertThat(row(id).get("status")).isEqualTo(approved ? "CONFIRMED" : "CANCELLED");
            }
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void heldRental_isNotCancelledWhilePaymentMayRun_butOnTheFirstRunAfterTheConfirm() {
        UUID id = waitingRental();
        jdbc.update("UPDATE rentals SET status = 'HELD' WHERE id = ?", id);
        assertThat(asApp(() -> cancel(id))).isFalse();
        assertThat(asApp(() -> pending.cancel(id, "LICENCE_CHECK_FAILED", null))).isFalse();
        jdbc.update("UPDATE rentals SET status = 'CONFIRMED' WHERE id = ?", id); // HoldService.confirm after the payment
        assertThat(asApp(() -> cancel(id))).isTrue();
        assertThat(row(id).get("status")).isEqualTo("CANCELLED");
    }

    @Test
    void deadlineJobBeforeTheDeadline_andSecondRun_doNothing() {
        UUID id = waitingRental();
        assertThat(asApp(() -> pending.cancel(id, "LICENCE_DEADLINE", DEADLINE.minusSeconds(1)))).isFalse();
        assertThat(asApp(() -> cancel(id))).isTrue();
        assertThat(asApp(() -> cancel(id))).isFalse();
        assertThat(((Number) row(id).get("version")).longValue()).isEqualTo(1L);
    }
}
