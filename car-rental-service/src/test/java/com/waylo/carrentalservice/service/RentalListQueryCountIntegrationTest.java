package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.client.CrmClient;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.event.OutboxWriter;
import com.waylo.carrentalservice.repository.*;
import com.waylo.carrentalservice.service.RentalReturnService.Phase;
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
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/**
 * Partner "Kiralamalar" on a real PostgreSQL (own container): a page of 100 of 200 rentals costs as many statements as 20
 * of 20, licences and returns batched; phases, search and the day are applied in the database.
 */
@Testcontainers
class RentalListQueryCountIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID SMALL = UUID.randomUUID();
    static final UUID BIG = UUID.randomUUID();
    static HikariDataSource dataSource;
    static EntityManagerFactory emf;
    static TransactionTemplate tx;
    static RentalListService service;

    @BeforeAll
    static void setUp() throws Exception {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(POSTGRES.getJdbcUrl());
        dataSource.setUsername(POSTGRES.getUsername());
        dataSource.setPassword(POSTGRES.getPassword());
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            company(s, SMALL, 20);
            company(s, BIG, 200);
        }
        LocalContainerEntityManagerFactoryBean factory = new LocalContainerEntityManagerFactoryBean();
        factory.setDataSource(dataSource);
        factory.setPersistenceProvider(new HibernatePersistenceProvider());
        factory.setPackagesToScan("com.waylo.carrentalservice.domain");
        factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none", "hibernate.generate_statistics", "true"));
        factory.afterPropertiesSet();
        emf = factory.getObject();
        tx = new TransactionTemplate(new JpaTransactionManager(emf));
        JpaRepositoryFactory repos = new JpaRepositoryFactory(SharedEntityManagerCreator.createSharedEntityManager(emf));
        RentalRepository rentals = repos.getRepository(RentalRepository.class);
        RentalReturnRepository returns = repos.getRepository(RentalReturnRepository.class);
        AuthGateway auth = mock(AuthGateway.class);
        Clock clock = Clock.systemUTC();
        FleetService fleet = new FleetService(auth, mock(CarSettings.class), clock, mock(BranchRepository.class),
                mock(VehicleRepository.class), mock(CategoryRateRepository.class), mock(OneWayRouteRepository.class),
                mock(CarDocumentRepository.class), rentals, repos.getRepository(DriverLicenceRepository.class), mock(CrmClient.class), returns);
        RentalReturnService rr = new RentalReturnService(auth, rentals, returns, mock(RentalReturnPhotoRepository.class),
                mock(CategoryRateRepository.class), mock(OutboxWriter.class), clock, System.getProperty("java.io.tmpdir"));
        service = new RentalListService(auth, rentals, fleet, rr, clock);
    }

    /**
     * n rentals: i%5 = 0 to pick up (pickup in i hours, licence pending with a licence row), 1 on rent, 2 return pending
     * (return 10 hours ago), 3 completed (a return record), 4 cancelled. Plate 34ABC for BIG rental 7, name "Ayşe Kaya" for 12.
     */
    private static void company(Statement s, UUID org, int n) throws Exception {
        UUID branch = UUID.randomUUID(), vehicle = UUID.randomUUID(), plated = UUID.randomUUID();
        s.execute("INSERT INTO branches (id, organization_id, name, city, address, open_time, close_time) VALUES ('" + branch + "', '" + org
                + "', 'Merkez', 'İstanbul', 'Adres', '08:00', '20:00')");
        for (UUID v : List.of(vehicle, plated)) {
            s.execute("INSERT INTO vehicles (id, organization_id, home_branch_id, plate_number, brand, model, year, category, transmission,"
                    + " fuel_type, seat_count) VALUES ('" + v + "', '" + org + "', '" + branch + "', '" + (v == plated ? "34ABC" : "06X")
                    + org.toString().substring(0, 4) + "', 'Fiat', 'Egea', 2024, 'ECONOMY', 'MANUAL', 'PETROL', 5)");
        }
        for (int i = 0; i < n; i++) {
            UUID id = UUID.randomUUID(), customer = UUID.randomUUID();
            int kind = i % 5;
            String pickup = kind == 0 ? "now() + interval '" + (i + 1) + " hours'" : "now() - interval '2 days'";
            String ret = kind == 2 ? "now() - interval '10 hours'" : kind == 0 ? pickup + " + interval '1 day'" : "now() + interval '3 days'";
            String status = kind == 4 ? "CANCELLED" : "CONFIRMED";
            String picked = kind == 1 || kind == 2 || kind == 3 ? "now() - interval '2 days'" : "NULL";
            String name = org.equals(BIG) && i == 12 ? "'Ayşe Kaya'" : "NULL";
            UUID v = org.equals(BIG) && i == 7 ? plated : vehicle;
            s.execute("INSERT INTO rentals (id, organization_id, customer_id, vehicle_id, pickup_branch_id, return_branch_id, category,"
                    + " transmission, pickup_at, return_at, chargeable_days, daily_rate, one_way_fee, total_amount, currency, deposit_amount,"
                    + " driver_age, status, hold_expires_at, idempotency_key, licence_pending, picked_up_at, licence_full_name, order_correlation_id)"
                    + " VALUES ('" + id + "', '" + org + "', '" + customer + "', '" + v + "', '" + branch + "', '" + branch + "', 'ECONOMY', 'MANUAL', "
                    + pickup + ", " + ret + ", 3, 100, 0, 300, 'TRY', 500, 30, '" + status + "', now(), '" + id + "', " + (kind == 0) + ", "
                    + picked + ", " + name + ", '" + UUID.randomUUID() + "')");
            if (kind == 0) {
                s.execute("INSERT INTO driver_licences (id, user_id, full_name, licence_class, birth_date, issue_date, expiry_date,"
                        + " front_storage_key, front_content_type, back_storage_key, back_content_type, status, submitted_at) VALUES ('" + UUID.randomUUID()
                        + "', '" + customer + "', 'Sürücü " + i + "', 'B', '1990-01-01', '2010-01-01', '2035-01-01', 'f', 'image/jpeg', 'b',"
                        + " 'image/jpeg', 'PENDING', now())");
            }
            if (kind == 3) {
                s.execute("INSERT INTO rental_returns (id, rental_id, organization_id, version, returned_at, vehicle_condition, recorded_by)"
                        + " VALUES ('" + UUID.randomUUID() + "', '" + id + "', '" + org + "', 1, now(), 'NO_DAMAGE', '" + UUID.randomUUID() + "')");
            }
        }
    }

    @AfterAll
    static void tearDown() {
        if (emf != null) emf.close();
        if (dataSource != null) dataSource.close();
    }

    private static RentalListService.RentalPage page(UUID org, Phase phase, String q, LocalDate day, int p, int size) {
        return tx.execute(x -> service.list(UUID.randomUUID(), org, new RentalListService.Filter(phase, q, day, p, size)));
    }

    private static long statements(UUID org, int size) {
        Statistics st = emf.unwrap(SessionFactory.class).getStatistics();
        st.clear();
        var p = page(org, Phase.TO_PICK_UP, null, null, 0, size);
        assertThat(p.items()).hasSize(size).allSatisfy(r -> assertThat(r.driverLicence()).isNotNull());
        return st.getPrepareStatementCount();
    }

    @Test
    void aPageOf200RentalsCostsAsManyStatementsAsAPageOf20() {
        // 40 of 200 are to be picked up (BIG), 4 of 20 (SMALL): the same page size as rows on each side
        long small = statements(SMALL, 4);
        long big = statements(BIG, 40);
        assertThat(big).isEqualTo(small).isLessThanOrEqualTo(8); // page, count, tab counts, licences, returns, last returned
    }

    @Test
    void phasesCountsSearchDayAndDailyOrder() {
        var p = page(BIG, null, null, null, 0, 100);
        assertThat(p.total()).isEqualTo(40);
        assertThat(p.counts()).containsEntry(Phase.TO_PICK_UP, 40L).containsEntry(Phase.ON_RENT, 40L)
                .containsEntry(Phase.RETURN_PENDING, 40L).containsEntry(Phase.COMPLETED, 40L).containsEntry(Phase.CANCELLED, 40L);
        List<String> pickups = p.items().stream().map(r -> r.pickupAt().toString()).toList();
        assertThat(pickups).isSorted();
        assertThat(p.states()).allMatch(s -> s.phase() == Phase.TO_PICK_UP);
        assertThat(page(BIG, Phase.RETURN_PENDING, null, null, 0, 100).states()).allMatch(s -> s.overdue());
        assertThat(page(BIG, Phase.COMPLETED, null, null, 0, 100).states()).allMatch(s -> s.returnRecordedAt() != null);
        assertThat(page(BIG, Phase.ON_RENT, "34abc", null, 0, 100).total()).isZero(); // rental 7 is in kind 2
        assertThat(page(BIG, Phase.RETURN_PENDING, "34abc", null, 0, 100).total()).isEqualTo(1);
        assertThat(page(BIG, Phase.RETURN_PENDING, "ayşe", null, 0, 100).total()).isEqualTo(1);
        assertThat(page(BIG, Phase.TO_PICK_UP, null, LocalDate.now(CarSettings.ZONE).plusDays(30), 0, 100).total()).isZero();
        var second = page(BIG, Phase.TO_PICK_UP, null, null, 1, 10);
        assertThat(second.items()).extracting(r -> r.id())
                .doesNotContainAnyElementsOf(page(BIG, Phase.TO_PICK_UP, null, null, 0, 10).items().stream().map(r -> r.id()).toList());
        assertThat(RentalListService.pattern("#AB")).isEqualTo("%ab%");
        assertThat(RentalListService.pattern(" ")).isEmpty();
    }
}
