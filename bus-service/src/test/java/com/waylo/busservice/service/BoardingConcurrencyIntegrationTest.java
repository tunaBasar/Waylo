package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.exception.ConflictException;
import com.waylo.busservice.repository.*;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.hibernate.jpa.HibernatePersistenceProvider;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.data.jpa.repository.support.JpaRepositoryFactory;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Clock;
import java.util.*;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

/**
 * BUS-BOARDING-CONTRACT.md 3 on a real PostgreSQL (own container, never the running stack): two conductors ticking at
 * once end with one tick and the first person stays; parallel single ticks and "Hepsi bindi" lose nothing.
 */
@Testcontainers
class BoardingConcurrencyIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID ORG = UUID.randomUUID();
    static final UUID TRIP = UUID.randomUUID();
    static final UUID PAST_TRIP = UUID.randomUUID();
    static HikariDataSource dataSource;
    static EntityManagerFactory emf;
    static TransactionTemplate tx;
    static BoardingService boarding;
    static int seatCounter = 1;

    @BeforeAll
    static void setUp() throws Exception {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(POSTGRES.getJdbcUrl());
        dataSource.setUsername(POSTGRES.getUsername());
        dataSource.setPassword(POSTGRES.getPassword());
        dataSource.setMaximumPoolSize(6);
        UUID t1 = UUID.randomUUID(), t2 = UUID.randomUUID(), bus = UUID.randomUUID();
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.execute("INSERT INTO terminals (id, city, name) VALUES ('" + t1 + "', 'Ankara', 'AŞTİ'), ('" + t2 + "', 'İstanbul', 'Esenler')");
            s.execute("INSERT INTO buses (id, organization_id, plate_number, brand, model, year, layout, row_count, seat_count) VALUES ('"
                    + bus + "', '" + ORG + "', '06ABC01', 'Mercedes', 'Tourismo', 2022, 'TWO_PLUS_TWO', 10, 40)");
            trip(s, TRIP, bus, t1, t2, "interval '1 hour'");
            trip(s, PAST_TRIP, bus, t1, t2, "interval '-2 hours'");
        }
        LocalContainerEntityManagerFactoryBean factory = new LocalContainerEntityManagerFactoryBean();
        factory.setDataSource(dataSource);
        factory.setPersistenceProvider(new HibernatePersistenceProvider());
        factory.setPackagesToScan("com.waylo.busservice.domain");
        factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none"));
        factory.afterPropertiesSet();
        emf = factory.getObject();
        tx = new TransactionTemplate(new JpaTransactionManager(emf));
        EntityManager shared = SharedEntityManagerCreator.createSharedEntityManager(emf);
        JpaRepositoryFactory repos = new JpaRepositoryFactory(shared);
        boarding = new BoardingService(mock(AuthGateway.class), repos.getRepository(TripRepository.class),
                repos.getRepository(TripStopRepository.class), repos.getRepository(TerminalRepository.class),
                repos.getRepository(BookingRepository.class), repos.getRepository(TicketRepository.class), Clock.systemUTC());
    }

    private static void trip(Statement s, UUID id, UUID bus, UUID t1, UUID t2, String offset) throws Exception {
        s.execute("INSERT INTO trips (id, organization_id, bus_id, code, status, departure_at, currency) VALUES ('"
                + id + "', '" + ORG + "', '" + bus + "', 'T1', 'PUBLISHED', now() + " + offset + ", 'TRY')");
        s.execute("INSERT INTO trip_stops (id, trip_id, seq, terminal_id, arrival_at, departure_at) VALUES ('"
                + UUID.randomUUID() + "', '" + id + "', 0, '" + t1 + "', now() + " + offset + ", now() + " + offset + "), ('"
                + UUID.randomUUID() + "', '" + id + "', 1, '" + t2 + "', now() + " + offset + " + interval '6 hours', now() + " + offset + " + interval '6 hours')");
    }

    @AfterAll
    static void tearDown() {
        if (emf != null) emf.close();
        if (dataSource != null) dataSource.close();
    }

    /** A CONFIRMED booking with n CONFIRMED tickets and one CANCELLED ticket; returns booking id then ticket ids. */
    private static List<UUID> booking(UUID trip, int n) throws Exception {
        UUID b = UUID.randomUUID();
        List<UUID> out = new ArrayList<>(List.of(b));
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.execute("INSERT INTO bookings (id, organization_id, customer_id, trip_id, from_seq, to_seq, currency, total_amount, status,"
                    + " hold_expires_at, idempotency_key) VALUES ('" + b + "', '" + ORG + "', '" + UUID.randomUUID() + "', '" + trip
                    + "', 0, 1, 'TRY', 1500, 'CONFIRMED', now(), '" + b + "')");
            for (int i = 0; i <= n; i++) {
                UUID t = UUID.randomUUID();
                String status = i == n ? "CANCELLED" : "CONFIRMED";
                s.execute("INSERT INTO tickets (id, booking_id, trip_id, seat_no, from_seq, to_seq, passenger_name, gender, price, status,"
                        + " hold_expires_at) VALUES ('" + t + "', '" + b + "', '" + trip + "', " + (seatCounter++) + ", 0, 1, 'Yolcu " + i
                        + "', 'FEMALE', 500, '" + status + "', now())");
                if (i < n) out.add(t);
            }
        }
        return out;
    }

    private static String boardedBy(UUID ticket) throws Exception {
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement();
             ResultSet r = s.executeQuery("SELECT boarded_by FROM tickets WHERE id = '" + ticket + "'")) {
            r.next();
            return r.getString(1);
        }
    }

    private static <T> Callable<T> at(CountDownLatch go, Callable<T> body) {
        return () -> { go.await(); return tx.execute(s -> { try { return body.call(); } catch (Exception e) { throw new RuntimeException(e); } }); };
    }

    @Test
    void twoConductorsTickTheSamePassengerAtOnceOneTickTheFirstPersonStays() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int round = 0; round < 10; round++) {
                UUID ticket = booking(TRIP, 1).get(1);
                UUID a = UUID.randomUUID(), b = UUID.randomUUID();
                CountDownLatch go = new CountDownLatch(1);
                Future<?> fa = pool.submit(at(go, () -> boarding.setTicket(a, ORG, ticket, true)));
                Future<?> fb = pool.submit(at(go, () -> boarding.setTicket(b, ORG, ticket, true)));
                go.countDown();
                fa.get(30, TimeUnit.SECONDS);
                fb.get(30, TimeUnit.SECONDS);
                assertThat(boardedBy(ticket)).as("round %d", round).isIn(a.toString(), b.toString());
            }
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void parallelSingleTicksAndHepsiBindiLoseNoTickAndCancelledNeverCounts() throws Exception {
        List<UUID> ids = booking(TRIP, 3);
        UUID bookingId = ids.get(0);
        ExecutorService pool = Executors.newFixedThreadPool(3);
        try {
            CountDownLatch go = new CountDownLatch(1);
            UUID u = UUID.randomUUID();
            Future<?> f1 = pool.submit(at(go, () -> boarding.setTicket(u, ORG, ids.get(1), true)));
            Future<?> f2 = pool.submit(at(go, () -> boarding.setTicket(u, ORG, ids.get(2), true)));
            Future<?> f3 = pool.submit(at(go, () -> boarding.setBooking(u, ORG, bookingId, true)));
            go.countDown();
            f1.get(30, TimeUnit.SECONDS);
            f2.get(30, TimeUnit.SECONDS);
            f3.get(30, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }
        var list = tx.execute(s -> boarding.list(UUID.randomUUID(), ORG, TRIP));
        var mine = list.rows().stream().filter(r -> r.bookingId().equals(bookingId)).toList();
        assertThat(mine).hasSize(3).allMatch(r -> r.boardedAt() != null && r.open());
        // take one back while boarding is open
        tx.execute(s -> boarding.setTicket(UUID.randomUUID(), ORG, ids.get(3), false));
        assertThat(boardedBy(ids.get(3))).isNull();
    }

    @Test
    void tripListReadsOnlyTheWindowWithCountsAndLeavesCancelledOut() throws Exception {
        List<UUID> ids = booking(TRIP, 2);
        tx.execute(s -> boarding.setTicket(UUID.randomUUID(), ORG, ids.get(1), true));
        UUID far = UUID.randomUUID();
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.execute("INSERT INTO trips (id, organization_id, bus_id, code, status, departure_at, currency) SELECT '" + far
                    + "', organization_id, bus_id, 'FAR', 'PUBLISHED', now() + interval '3 days', 'TRY' FROM trips WHERE id = '" + TRIP + "'");
        }
        var list = tx.execute(s -> boarding.trips(UUID.randomUUID(), ORG));
        assertThat(list).extracting(BoardingService.BoardingTrip::tripId).contains(TRIP).doesNotContain(far);
        var mine = list.stream().filter(t -> t.tripId().equals(TRIP)).findFirst().orElseThrow();
        assertThat(mine.route()).isEqualTo("Ankara - İstanbul");
        var full = tx.execute(s -> boarding.list(UUID.randomUUID(), ORG, TRIP));
        assertThat(mine.passengers()).isEqualTo(full.passengers());
        assertThat(mine.boarded()).isEqualTo(full.boarded()).isPositive();
    }

    @Test
    void gelmediReplacesTheTickAndBindiReplacesGelmedi() throws Exception {
        UUID ticket = booking(TRIP, 1).get(1);
        tx.execute(s -> boarding.setTicket(UUID.randomUUID(), ORG, ticket, BoardingService.State.BOARDED));
        var r = tx.execute(s -> boarding.setTicket(UUID.randomUUID(), ORG, ticket, BoardingService.State.NO_SHOW));
        assertThat(r.noShowAt()).isNotNull();
        assertThat(r.boardedAt()).isNull();
        r = tx.execute(s -> boarding.setTicket(UUID.randomUUID(), ORG, ticket, BoardingService.State.BOARDED));
        assertThat(r.boardedAt()).isNotNull();
        assertThat(r.noShowAt()).isNull();
    }

    @Test
    void companySoldSeatsAreListedTickedAndCounted() throws Exception {
        UUID block = UUID.randomUUID();
        int seat = 39;
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.execute("INSERT INTO seat_blocks (id, organization_id, trip_id, seat_no, from_seq, to_seq, passenger_name, created_by,"
                    + " created_at, updated_at) VALUES ('" + block + "', '" + ORG + "', '" + TRIP + "', " + seat
                    + ", 0, 1, 'Kağıt Yolcu', '" + UUID.randomUUID() + "', now(), now())");
        }
        var before = tx.execute(s -> boarding.list(UUID.randomUUID(), ORG, TRIP));
        var row = before.rows().stream().filter(x -> x.ticketId().equals(block)).findFirst().orElseThrow();
        assertThat(row.companySale()).isTrue();
        assertThat(row.bookingId()).isNull();
        var ticked = tx.execute(s -> boarding.setBlock(UUID.randomUUID(), ORG, block, BoardingService.State.BOARDED));
        assertThat(ticked.boardedAt()).isNotNull();
        var after = tx.execute(s -> boarding.list(UUID.randomUUID(), ORG, TRIP));
        assertThat(after.boarded()).isEqualTo(before.boarded() + 1);
        var trip = tx.execute(s -> boarding.trips(UUID.randomUUID(), ORG)).stream().filter(t -> t.tripId().equals(TRIP)).findFirst().orElseThrow();
        assertThat(trip.passengers()).isEqualTo(after.passengers());
    }

    @Test
    void arrivedTicksASinglePassengerButNotABookingOfSeveral() throws Exception {
        List<UUID> one = booking(TRIP, 1);
        var r1 = tx.execute(s -> boarding.arrived(one.get(0), UUID.randomUUID()));
        assertThat(r1.passengers()).isEqualTo(1);
        assertThat(r1.boarded()).isEqualTo(1);
        List<UUID> three = booking(TRIP, 3);
        var r3 = tx.execute(s -> boarding.arrived(three.get(0), UUID.randomUUID()));
        assertThat(r3.passengers()).isEqualTo(3);
        assertThat(r3.boarded()).isZero();
    }

    @Test
    void afterTheBoardingWindowATickIsRefusedAndTheRowIsClosed() throws Exception {
        List<UUID> ids = booking(PAST_TRIP, 1);
        assertThatThrownBy(() -> tx.execute(s -> boarding.setTicket(UUID.randomUUID(), ORG, ids.get(1), true)))
                .isInstanceOf(ConflictException.class).hasMessageContaining("closed");
        var list = tx.execute(s -> boarding.list(UUID.randomUUID(), ORG, PAST_TRIP));
        assertThat(list.rows()).allMatch(r -> !r.open() && r.boardedAt() == null);
        var arrived = tx.execute(s -> boarding.arrived(ids.get(0), UUID.randomUUID()));
        assertThat(arrived.boarded()).isZero();
    }
}
