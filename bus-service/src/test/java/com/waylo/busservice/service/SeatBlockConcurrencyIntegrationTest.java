package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.client.OrgInfo;
import com.waylo.busservice.config.BusSettings;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.BusDtos.HoldRequest;
import com.waylo.busservice.dto.BusDtos.PassengerItem;
import com.waylo.busservice.dto.SeatPlanDtos.SeatBlockItem;
import com.waylo.busservice.dto.SeatPlanDtos.SeatBlockRequest;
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
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * DECISIONS-3112 3.2 on a real PostgreSQL (own container, never the running stack): a company block and a customer hold
 * take the same trip row lock, so of two parallel attempts on one seat exactly one wins, every round.
 */
@Testcontainers
class SeatBlockConcurrencyIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID ORG = UUID.randomUUID();
    static final UUID TRIP = UUID.randomUUID();
    static final UUID USER = UUID.randomUUID();
    static HikariDataSource dataSource;
    static EntityManagerFactory emf;
    static TransactionTemplate tx;
    static HoldService holds;
    static SeatBlockService blocks;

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
            s.execute("INSERT INTO trips (id, organization_id, bus_id, code, status, departure_at, currency) VALUES ('"
                    + TRIP + "', '" + ORG + "', '" + bus + "', 'T1', 'PUBLISHED', now() + interval '5 days', 'TRY')");
            s.execute("INSERT INTO trip_stops (id, trip_id, seq, terminal_id, arrival_at, departure_at) VALUES ('"
                    + UUID.randomUUID() + "', '" + TRIP + "', 0, '" + t1 + "', now() + interval '5 days', now() + interval '5 days'), ('"
                    + UUID.randomUUID() + "', '" + TRIP + "', 1, '" + t2 + "', now() + interval '5 days 6 hours', now() + interval '5 days 6 hours')");
            s.execute("INSERT INTO trip_fares (id, trip_id, from_seq, to_seq, price) VALUES ('" + UUID.randomUUID() + "', '" + TRIP + "', 0, 1, 500)");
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

        AuthGateway auth = mock(AuthGateway.class);
        when(auth.lookupOrEmpty(ORG)).thenReturn(Optional.of(new OrgInfo(ORG, "Acme Bus", "ACTIVE", "BUS", "COMPANY")));
        BusDocumentRepository docs = mock(BusDocumentRepository.class);
        LocalDate far = LocalDate.now().plusYears(3);
        when(docs.findByOrganizationIdAndBusIdIsNull(ORG)).thenReturn(List.of(doc(DocumentType.TRANSPORT_AUTHORIZATION, far),
                doc(DocumentType.TAX_CERTIFICATE, null), doc(DocumentType.AGENCY_CONTRACT, null)));
        when(docs.findByBusId(any())).thenReturn(List.of(doc(DocumentType.VEHICLE_REGISTRATION, far),
                doc(DocumentType.VEHICLE_CARD, far), doc(DocumentType.TRAFFIC_INSURANCE, far),
                doc(DocumentType.SEAT_ACCIDENT_INSURANCE, far)));
        SalesGate gate = mock(SalesGate.class);
        when(gate.open()).thenReturn(true);
        OrganizationSettingsRepository orgSettings = mock(OrganizationSettingsRepository.class);
        Clock clock = Clock.systemUTC();
        TripRepository trips = repos.getRepository(TripRepository.class);
        TripStopRepository stops = repos.getRepository(TripStopRepository.class);
        TerminalRepository terminals = repos.getRepository(TerminalRepository.class);
        BusRepository buses = repos.getRepository(BusRepository.class);
        TicketRepository tickets = repos.getRepository(TicketRepository.class);
        holds = new HoldService(auth, new BusSettings(true, 15, 30), clock, trips, stops,
                repos.getRepository(TripFareRepository.class), buses, terminals, docs,
                repos.getRepository(BookingRepository.class), tickets, gate, orgSettings);
        blocks = new SeatBlockService(auth, clock, trips, stops, terminals, buses, tickets,
                repos.getRepository(SeatBlockRepository.class));
    }

    @AfterAll
    static void tearDown() {
        if (emf != null) emf.close();
        if (dataSource != null) dataSource.close();
    }

    private static BusDocument doc(DocumentType type, LocalDate until) {
        BusDocument d = new BusDocument();
        d.type = type;
        d.status = DocumentStatus.APPROVED;
        d.validUntil = until;
        if (type == DocumentType.TRANSPORT_AUTHORIZATION) d.authorizationType = AuthorizationType.D1;
        d.createdAt = Instant.now();
        return d;
    }

    private static Callable<Boolean> attempt(CountDownLatch go, Supplier<Object> body) {
        return () -> {
            go.await();
            try {
                tx.execute(s -> body.get());
                return true;
            } catch (ConflictException e) {
                assertThat(e.getMessage()).contains("no longer available");
                return false;
            }
        };
    }

    private static long occupants(int seat) {
        Long n = tx.execute(s -> ((Number) EntityManagerHolder.em().createNativeQuery(
                "SELECT (SELECT count(*) FROM tickets WHERE trip_id = '" + TRIP + "' AND seat_no = " + seat + " AND status = 'HELD')"
                        + " + (SELECT count(*) FROM seat_blocks WHERE trip_id = '" + TRIP + "' AND seat_no = " + seat + " AND released_at IS NULL)")
                .getSingleResult()).longValue());
        return n == null ? 0 : n;
    }

    /** Small holder so the count query uses the transaction's entity manager. */
    static final class EntityManagerHolder {
        static EntityManager em() { return org.springframework.orm.jpa.EntityManagerFactoryUtils.getTransactionalEntityManager(emf); }
    }

    private static HoldRequest hold(int seat, int round) {
        // same gender everywhere: only the shared lock decides who gets the seat
        PassengerItem p = new PassengerItem(seat, "Ayşe Yılmaz", Gender.FEMALE, "TCKN", HoldServiceTest.tckn(seat * 7 + round), null,
                null, LocalDate.of(1990, 5, 1), null, null, null);
        return new HoldRequest(TRIP, 0, 1, List.of(p), UUID.randomUUID(), "race-" + seat + "-" + round, "corr",
                "+90 532 000 00 00", "ayse@example.com", true);
    }

    @Test
    void blockAndCustomerHoldOnOneSeatExactlyOneWinsEveryRound() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int round = 0; round < 12; round++) {
                int seat = round * 3 + 1; // 1, 4, 7, ... never neighbours of each other's rounds
                CountDownLatch go = new CountDownLatch(1);
                int r = round;
                Future<Boolean> a = pool.submit(attempt(go, () -> holds.hold(hold(seat, r))));
                Future<Boolean> b = pool.submit(attempt(go, () -> blocks.block(USER, ORG, TRIP,
                        new SeatBlockRequest(0, 1, List.of(new SeatBlockItem(seat, Gender.FEMALE)), null, null))));
                go.countDown();
                int wins = (a.get(30, TimeUnit.SECONDS) ? 1 : 0) + (b.get(30, TimeUnit.SECONDS) ? 1 : 0);
                assertThat(wins).as("round %d", round).isEqualTo(1);
                assertThat(occupants(seat)).as("round %d", round).isEqualTo(1);
            }
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void twoBlocksOnOneSeatExactlyOneWins() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            int seat = 40;
            CountDownLatch go = new CountDownLatch(1);
            Supplier<Object> one = () -> blocks.block(USER, ORG, TRIP,
                    new SeatBlockRequest(0, 1, List.of(new SeatBlockItem(seat, Gender.MALE)), "Kasa", null));
            Future<Boolean> a = pool.submit(attempt(go, one));
            Future<Boolean> b = pool.submit(attempt(go, one));
            go.countDown();
            assertThat((a.get(30, TimeUnit.SECONDS) ? 1 : 0) + (b.get(30, TimeUnit.SECONDS) ? 1 : 0)).isEqualTo(1);
            assertThat(occupants(seat)).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
    }
}
