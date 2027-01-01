package com.waylo.packagebookingservice.tour;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * DECISIONS-3112-CONTRACT 8.3 trap: the last place is sold once. Real PostgreSQL with the V36/V37 schema; many buyers
 * run the capacity guard {@link TourDepartureRepository#TAKE} at the same moment, each on its own connection and
 * transaction; exactly one gets the last place and {@code taken} never passes the capacity.
 */
@Testcontainers
class TourCapacityRaceIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    @BeforeAll
    static void migrate() {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
    }

    static Connection connect() throws Exception {
        return DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    }

    static UUID departure(int capacity, int taken, String state) throws Exception {
        UUID tour = UUID.randomUUID();
        UUID dep = UUID.randomUUID();
        try (Connection c = connect(); Statement s = c.createStatement()) {
            s.execute("INSERT INTO tours (id, organization_id, agency_name, status, title, summary, departure_city, days, nights,"
                    + " price_adult, created_by, created_at, updated_at) VALUES ('" + tour + "', '" + UUID.randomUUID()
                    + "', 'Acente', 'PUBLISHED', 'Kapadokya turu', 'İki gün Kapadokya', 'İstanbul', 2, 1, 1000, '"
                    + UUID.randomUUID() + "', now(), now())");
            s.execute("INSERT INTO tour_departures (id, tour_id, start_date, start_time, capacity, taken, state) VALUES ('" + dep
                    + "', '" + tour + "', current_date + 30, '08:00', " + capacity + ", " + taken + ", '" + state + "')");
        }
        return dep;
    }

    static int take(UUID dep, int n) throws Exception {
        // TAKE uses :n twice and :id once: bind in order of appearance
        String bound = TourDepartureRepository.TAKE.replace(":n", "CAST(? AS int)").replace(":id", "CAST(? AS uuid)");
        try (Connection c = connect()) {
            c.setAutoCommit(false);
            try (PreparedStatement p = c.prepareStatement(bound)) {
                p.setInt(1, n);
                p.setString(2, dep.toString());
                p.setInt(3, n);
                int rows = p.executeUpdate();
                c.commit();
                return rows;
            }
        }
    }

    static int taken(UUID dep) throws Exception {
        try (Connection c = connect(); Statement s = c.createStatement();
             ResultSet r = s.executeQuery("SELECT taken FROM tour_departures WHERE id = '" + dep + "'")) {
            r.next();
            return r.getInt(1);
        }
    }

    @Test
    void lastPlace_twentyParallelBuyers_exactlyOneWins() throws Exception {
        UUID dep = departure(10, 9, "OPEN");
        int buyers = 20;
        ExecutorService pool = Executors.newFixedThreadPool(buyers);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> results = new ArrayList<>();
        for (int i = 0; i < buyers; i++) {
            results.add(pool.submit(() -> {
                start.await();
                return take(dep, 1);
            }));
        }
        start.countDown();
        int wins = 0;
        for (Future<Integer> f : results) wins += f.get();
        pool.shutdown();
        assertThat(wins).isEqualTo(1);
        assertThat(taken(dep)).isEqualTo(10);
    }

    @Test
    void partyLargerThanFreePlaces_isRefused_andClosedDepartureSellsNothing() throws Exception {
        UUID dep = departure(10, 8, "OPEN");
        assertThat(take(dep, 3)).isZero();
        assertThat(take(dep, 2)).isEqualTo(1);
        assertThat(taken(dep)).isEqualTo(10);
        UUID closed = departure(10, 0, "CLOSED");
        assertThat(take(closed, 1)).isZero();
        UUID cancelled = departure(10, 0, "CANCELLED");
        assertThat(take(cancelled, 1)).isZero();
    }

    static UUID departureWithMin(int daysAhead, String state) throws Exception {
        UUID dep = departure(10, 0, state);
        try (Connection c = connect(); Statement s = c.createStatement()) {
            s.execute("UPDATE tour_departures SET min_people = 5, start_date = current_date + " + daysAhead + " WHERE id = '" + dep + "'");
        }
        return dep;
    }

    /** DECISIONS-3112 8.4a: after the decision day (start minus 20) an OPEN departure below its minimum is not sold. */
    @Test
    void afterTheDecisionDayAnUndecidedDepartureTakesNoBooking() throws Exception {
        assertThat(take(departureWithMin(21, "OPEN"), 1)).isEqualTo(1);   // decision day tomorrow
        assertThat(take(departureWithMin(20, "OPEN"), 1)).isEqualTo(1);   // decision day today, still sold
        assertThat(take(departureWithMin(19, "OPEN"), 1)).isEqualTo(0);   // day passed, waits for the agency
        assertThat(take(departureWithMin(19, "GUARANTEED"), 1)).isEqualTo(1); // "Yine de yap" or minimum reached
        assertThat(take(departure(10, 0, "OPEN"), 1)).isEqualTo(1);        // no minimum, the rule does not apply
    }
}
