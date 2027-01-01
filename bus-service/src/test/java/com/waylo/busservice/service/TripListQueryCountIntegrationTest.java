package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.domain.TripStatus;
import com.waylo.busservice.repository.*;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.hibernate.SessionFactory;
import org.hibernate.jpa.HibernatePersistenceProvider;
import org.hibernate.stat.Statistics;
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
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/**
 * Partner trip list on a real PostgreSQL (own container): a page of 200 trips costs as many statements as a page of 20,
 * the window, status, line and order are applied in the database.
 */
@Testcontainers
class TripListQueryCountIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID SMALL = UUID.randomUUID();
    static final UUID BIG = UUID.randomUUID();
    static HikariDataSource dataSource;
    static EntityManagerFactory emf;
    static TransactionTemplate tx;
    static TripListService service;
    static UUID ankara, istanbul, izmir;

    @BeforeAll
    static void setUp() throws Exception {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(POSTGRES.getJdbcUrl());
        dataSource.setUsername(POSTGRES.getUsername());
        dataSource.setPassword(POSTGRES.getPassword());
        ankara = UUID.randomUUID();
        istanbul = UUID.randomUUID();
        izmir = UUID.randomUUID();
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.execute("INSERT INTO terminals (id, city, name) VALUES ('" + ankara + "', 'Ankara', 'AŞTİ'), ('" + istanbul
                    + "', 'İstanbul', 'Esenler'), ('" + izmir + "', 'İzmir', 'Otogar')");
            company(s, SMALL, 20);
            company(s, BIG, 200);
        }
        LocalContainerEntityManagerFactoryBean factory = new LocalContainerEntityManagerFactoryBean();
        factory.setDataSource(dataSource);
        factory.setPersistenceProvider(new HibernatePersistenceProvider());
        factory.setPackagesToScan("com.waylo.busservice.domain");
        factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none", "hibernate.generate_statistics", "true"));
        factory.afterPropertiesSet();
        emf = factory.getObject();
        tx = new TransactionTemplate(new JpaTransactionManager(emf));
        EntityManager shared = SharedEntityManagerCreator.createSharedEntityManager(emf);
        JpaRepositoryFactory repos = new JpaRepositoryFactory(shared);
        service = new TripListService(mock(AuthGateway.class), repos.getRepository(TripRepository.class),
                repos.getRepository(TripStopRepository.class), repos.getRepository(TerminalRepository.class),
                repos.getRepository(TripFareRepository.class), repos.getRepository(BusRepository.class),
                repos.getRepository(TicketRepository.class), Clock.systemUTC());
    }

    /** n trips over the next days (every third to İzmir, every fifth cancelled), each with stops, a fare and a seat block. */
    private static void company(Statement s, UUID org, int n) throws Exception {
        UUID bus = UUID.randomUUID();
        s.execute("INSERT INTO buses (id, organization_id, plate_number, brand, model, year, layout, row_count, seat_count) VALUES ('"
                + bus + "', '" + org + "', '06" + org.toString().substring(0, 5) + "', 'Mercedes', 'Tourismo', 2022, 'TWO_PLUS_TWO', 10, 40)");
        for (int i = 0; i < n; i++) {
            UUID trip = UUID.randomUUID();
            String at = "now() + interval '" + (i * 90) + " minutes' + interval '1 hour'";
            UUID to = i % 3 == 0 ? izmir : istanbul;
            s.execute("INSERT INTO trips (id, organization_id, bus_id, code, status, departure_at, currency) VALUES ('" + trip + "', '"
                    + org + "', '" + bus + "', 'T" + i + "', '" + (i % 5 == 4 ? "CANCELLED" : "PUBLISHED") + "', " + at + ", 'TRY')");
            s.execute("INSERT INTO trip_stops (id, trip_id, seq, terminal_id, arrival_at, departure_at) VALUES ('" + UUID.randomUUID()
                    + "', '" + trip + "', 0, '" + ankara + "', " + at + ", " + at + "), ('" + UUID.randomUUID() + "', '" + trip
                    + "', 1, '" + to + "', " + at + " + interval '6 hours', " + at + " + interval '6 hours')");
            s.execute("INSERT INTO trip_fares (id, trip_id, from_seq, to_seq, price) VALUES ('" + UUID.randomUUID() + "', '" + trip + "', 0, 1, 500)");
            s.execute("INSERT INTO seat_blocks (id, organization_id, trip_id, seat_no, from_seq, to_seq, created_by, created_at, updated_at)"
                    + " VALUES ('" + UUID.randomUUID() + "', '" + org + "', '" + trip + "', 3, 0, 1, '" + UUID.randomUUID() + "', now(), now())");
        }
    }

    @AfterAll
    static void tearDown() {
        if (emf != null) emf.close();
        if (dataSource != null) dataSource.close();
    }

    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Europe/Istanbul"));

    private static long statements(UUID org, int size) {
        Statistics st = emf.unwrap(SessionFactory.class).getStatistics();
        st.clear();
        TripListService.TripPage p = tx.execute(x -> service.list(UUID.randomUUID(), org,
                new TripListService.Filter(TODAY, TODAY.plusDays(30), null, null, null, false, 0, size)));
        assertThat(p.items()).hasSize(Math.min(size, org.equals(BIG) ? 200 : 20));
        assertThat(p.items()).allSatisfy(t -> {
            assertThat(t.stops()).hasSize(2);
            assertThat(t.fares()).hasSize(1);
            assertThat(t.soldSeats()).isEqualTo(1);
            assertThat(t.seatCount()).isEqualTo(40);
        });
        return st.getPrepareStatementCount();
    }

    @Test
    void aPageOf200TripsCostsAsManyStatementsAsAPageOf20() {
        // same page size as trips on the smaller side, so Spring Data runs the count query in both cases
        long small = statements(SMALL, 20);
        long big = statements(BIG, 100);
        assertThat(big).isEqualTo(small);
        assertThat(big).isLessThanOrEqualTo(10); // page, count, buses, stops, terminals, fares, tickets, blocks
    }

    @Test
    void windowStatusLineOrderAndPagesAreAppliedInTheDatabase() {
        var page0 = tx.execute(x -> service.list(UUID.randomUUID(), BIG, new TripListService.Filter(TODAY, TODAY.plusDays(30),
                TripStatus.PUBLISHED, "Ankara", "İzmir", false, 0, 10)));
        // 200 trips, every third to İzmir (67), of them every fifth index cancelled
        assertThat(page0.total()).isBetween(50L, 60L);
        assertThat(page0.items()).hasSize(10).allSatisfy(t -> {
            assertThat(t.status()).isEqualTo(TripStatus.PUBLISHED);
            assertThat(t.stops().get(t.stops().size() - 1).city()).isEqualTo("İzmir");
        });
        List<String> asc = page0.items().stream().map(t -> t.stops().get(0).departureAt().toString()).toList();
        assertThat(asc).isSorted();
        var desc = tx.execute(x -> service.list(UUID.randomUUID(), BIG, new TripListService.Filter(TODAY, TODAY.plusDays(30),
                null, null, null, true, 0, 5)));
        List<String> d = desc.items().stream().map(t -> t.stops().get(0).departureAt().toString()).toList();
        assertThat(d).isSortedAccordingTo(Comparator.reverseOrder());
        var later = tx.execute(x -> service.list(UUID.randomUUID(), BIG, new TripListService.Filter(TODAY, TODAY.plusDays(30),
                TripStatus.PUBLISHED, "Ankara", "İzmir", false, 1, 10)));
        assertThat(later.items()).extracting(t -> t.id()).doesNotContainAnyElementsOf(page0.items().stream().map(t -> t.id()).toList());
        var lines = tx.execute(x -> service.lines(UUID.randomUUID(), BIG));
        assertThat(lines).containsExactlyInAnyOrder(new TripListService.Line("Ankara", "İstanbul"), new TripListService.Line("Ankara", "İzmir"));
        var none = tx.execute(x -> service.list(UUID.randomUUID(), BIG, new TripListService.Filter(TODAY.minusDays(30), TODAY.minusDays(1),
                null, null, null, true, 0, 50)));
        assertThat(none.total()).isZero();
    }

    @Test
    void sizeIsCappedAt100() {
        var p = tx.execute(x -> service.list(UUID.randomUUID(), BIG, new TripListService.Filter(TODAY, TODAY.plusDays(30),
                null, null, null, false, 0, 1000)));
        assertThat(p.size()).isEqualTo(100);
        assertThat(p.items()).hasSize(100);
        assertThat(p.total()).isEqualTo(200);
    }
}
