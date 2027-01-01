package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.domain.BookingStatus;
import com.waylo.busservice.repository.*;
import com.zaxxer.hikari.HikariDataSource;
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

/** Partner "Biletler" on a real PostgreSQL: 200 bookings cost as many statements as 20; window, status, search in the database. */
@Testcontainers
class BookingListQueryCountIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID SMALL = UUID.randomUUID();
    static final UUID BIG = UUID.randomUUID();
    static final UUID ORDER = UUID.fromString("abcd1234-0000-0000-0000-000000000001");
    static HikariDataSource dataSource;
    static EntityManagerFactory emf;
    static TransactionTemplate tx;
    static BookingListService service;
    static final LocalDate TODAY = LocalDate.now(ZoneId.of("Europe/Istanbul"));

    @BeforeAll
    static void setUp() throws Exception {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(POSTGRES.getJdbcUrl());
        dataSource.setUsername(POSTGRES.getUsername());
        dataSource.setPassword(POSTGRES.getPassword());
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            UUID a = UUID.randomUUID(), b = UUID.randomUUID();
            s.execute("INSERT INTO terminals (id, city, name) VALUES ('" + a + "', 'Ankara', 'AŞTİ'), ('" + b + "', 'İstanbul', 'Esenler')");
            company(s, SMALL, 20, a, b);
            company(s, BIG, 200, a, b);
        }
        LocalContainerEntityManagerFactoryBean factory = new LocalContainerEntityManagerFactoryBean();
        factory.setDataSource(dataSource);
        factory.setPersistenceProvider(new HibernatePersistenceProvider());
        factory.setPackagesToScan("com.waylo.busservice.domain");
        factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none", "hibernate.generate_statistics", "true"));
        factory.afterPropertiesSet();
        emf = factory.getObject();
        tx = new TransactionTemplate(new JpaTransactionManager(emf));
        JpaRepositoryFactory repos = new JpaRepositoryFactory(SharedEntityManagerCreator.createSharedEntityManager(emf));
        service = new BookingListService(mock(AuthGateway.class), repos.getRepository(BookingRepository.class),
                repos.getRepository(TicketRepository.class), repos.getRepository(TripRepository.class), Clock.systemUTC());
    }

    /** n bookings of two passengers on 10 trips over the next days; every fourth cancelled; one booking with ORDER and "Ayşe Kaya". */
    private static void company(Statement s, UUID org, int n, UUID from, UUID to) throws Exception {
        UUID bus = UUID.randomUUID();
        s.execute("INSERT INTO buses (id, organization_id, plate_number, brand, model, year, layout, row_count, seat_count) VALUES ('"
                + bus + "', '" + org + "', '34" + org.toString().substring(0, 5) + "', 'Mercedes', 'Tourismo', 2022, 'TWO_PLUS_TWO', 10, 40)");
        List<UUID> trips = new ArrayList<>();
        for (int k = 0; k < 10; k++) {
            UUID trip = UUID.randomUUID();
            trips.add(trip);
            String at = "now() + interval '" + (k * 24 + 2) + " hours'";
            s.execute("INSERT INTO trips (id, organization_id, bus_id, code, status, departure_at, currency) VALUES ('" + trip + "', '"
                    + org + "', '" + bus + "', 'AB-" + k + "', 'PUBLISHED', " + at + ", 'TRY')");
            s.execute("INSERT INTO trip_stops (id, trip_id, seq, terminal_id, arrival_at, departure_at) VALUES ('" + UUID.randomUUID()
                    + "', '" + trip + "', 0, '" + from + "', " + at + ", " + at + "), ('" + UUID.randomUUID() + "', '" + trip
                    + "', 1, '" + to + "', " + at + " + interval '6 hours', " + at + " + interval '6 hours')");
        }
        for (int i = 0; i < n; i++) {
            UUID b = UUID.randomUUID();
            String status = i % 4 == 3 ? "CANCELLED" : "CONFIRMED";
            String corr = org.equals(BIG) && i == 7 ? ORDER.toString() : UUID.randomUUID().toString();
            s.execute("INSERT INTO bookings (id, organization_id, customer_id, trip_id, from_seq, to_seq, currency, total_amount, status,"
                    + " hold_expires_at, idempotency_key, order_correlation_id) VALUES ('" + b + "', '" + org + "', '" + UUID.randomUUID()
                    + "', '" + trips.get(i % 10) + "', 0, 1, 'TRY', 1000, '" + status + "', now(), '" + b + "', '" + corr + "')");
            for (int p = 0; p < 2; p++) {
                String name = org.equals(BIG) && i == 11 && p == 0 ? "Ayşe Kaya" : "Yolcu " + i + "-" + p;
                s.execute("INSERT INTO tickets (id, booking_id, trip_id, seat_no, from_seq, to_seq, passenger_name, gender, price, status,"
                        + " hold_expires_at) VALUES ('" + UUID.randomUUID() + "', '" + b + "', '" + trips.get(i % 10) + "', " + (i / 10 * 2 + p + 1)
                        + ", 0, 1, '" + name + "', 'FEMALE', 500, '" + status + "', now())");
            }
        }
    }

    @AfterAll
    static void tearDown() {
        if (emf != null) emf.close();
        if (dataSource != null) dataSource.close();
    }

    private static BookingListService.BookingPage page(UUID org, BookingStatus status, String q, int size) {
        return tx.execute(x -> service.list(UUID.randomUUID(), org, new BookingListService.Filter(TODAY, TODAY.plusDays(13), status, q, false, 0, size)));
    }

    private static long statements(UUID org, int size) {
        Statistics st = emf.unwrap(SessionFactory.class).getStatistics();
        st.clear();
        var p = page(org, null, null, size);
        assertThat(p.items()).hasSize(size).allSatisfy(b -> assertThat(b.tickets()).hasSize(2));
        return st.getPrepareStatementCount();
    }

    @Test
    void aPageOf200BookingsCostsAsManyStatementsAsAPageOf20() {
        long small = statements(SMALL, 20);
        long big = statements(BIG, 100);
        assertThat(big).isEqualTo(small).isLessThanOrEqualTo(5); // page, count, tickets, trips
    }

    @Test
    void statusWindowSearchAndBoardingOrderInTheDatabase() {
        assertThat(page(BIG, null, null, 100).total()).isEqualTo(200);
        assertThat(page(BIG, BookingStatus.CANCELLED, null, 100).total()).isEqualTo(50);
        assertThat(page(BIG, BookingStatus.CONFIRMED, null, 100).items()).allMatch(b -> b.status() == BookingStatus.CONFIRMED);
        assertThat(page(BIG, null, "#ABCD1234", 10).items()).singleElement().satisfies(b -> assertThat(b.tickets()).hasSize(2));
        assertThat(page(BIG, null, "ayşe", 10).total()).isEqualTo(1);
        assertThat(page(BIG, null, "ab-3", 100).total()).isEqualTo(20);
        List<String> boarding = page(BIG, null, null, 100).items().stream().map(b -> b.boardingAt().toString()).toList();
        assertThat(boarding).isSorted();
        var past = tx.execute(x -> service.list(UUID.randomUUID(), BIG,
                new BookingListService.Filter(TODAY.minusDays(30), TODAY.minusDays(1), null, null, true, 0, 50)));
        assertThat(past.total()).isZero();
        assertThat(BookingListService.pattern("#AB")).isEqualTo("%ab%");
        assertThat(BookingListService.pattern("a")).isNull();
        assertThat(BookingListService.pattern("50%_")).isEqualTo("%50%");
    }
}
