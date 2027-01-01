package com.waylo.carrentalservice.repository;

import com.waylo.carrentalservice.domain.Rental;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.hibernate.jpa.HibernatePersistenceProvider;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * D125 V15 on a real PostgreSQL as waylo_app: two parallel writers never store overlapping seasons of one rate (the
 * trigger locks the rate row), seasons are isolated per organization, and rentals.price_lines round-trips through JPA.
 */
@Testcontainers
class CategoryRateSeasonIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static JdbcTemplate jdbc;
    static TransactionTemplate tx;
    static EntityManagerFactory emf;
    static final UUID ORG = UUID.randomUUID();
    static final UUID OTHER = UUID.randomUUID();
    static final UUID BRANCH = UUID.randomUUID();
    static final UUID VEHICLE = UUID.randomUUID();

    @BeforeAll
    static void migrate() {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        DriverManagerDataSource ds = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        jdbc = new JdbcTemplate(ds);
        tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
        jdbc.update("INSERT INTO branches (id, organization_id, name, city, address, open_time, close_time) "
                + "VALUES (?, ?, 'Merkez', 'Antalya', 'Adres', '08:00', '20:00')", BRANCH, ORG);
        jdbc.update("INSERT INTO vehicles (id, organization_id, home_branch_id, plate_number, brand, model, year, category, "
                + "transmission, fuel_type, seat_count) VALUES (?, ?, ?, '07ABC01', 'Fiat', 'Egea', 2024, 'ECONOMY', "
                + "'MANUAL', 'PETROL', 5)", VEHICLE, ORG, BRANCH);
        LocalContainerEntityManagerFactoryBean factory = new LocalContainerEntityManagerFactoryBean();
        factory.setDataSource(ds);
        factory.setPersistenceProvider(new HibernatePersistenceProvider());
        factory.setPackagesToScan("com.waylo.carrentalservice.domain");
        factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none",
                "hibernate.physical_naming_strategy", "org.hibernate.boot.model.naming.CamelCaseToUnderscoresNamingStrategy"));
        factory.afterPropertiesSet();
        emf = factory.getObject();
    }

    @AfterAll
    static void close() {
        if (emf != null) emf.close();
    }

    private static UUID rate(String category) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO category_rates (id, organization_id, branch_id, category, transmission, currency, daily_rate, "
                + "deposit_amount, min_driver_age, min_license_years) VALUES (?, ?, ?, ?, 'MANUAL', 'TRY', 1200, 500, 21, 1)",
                id, ORG, BRANCH, category);
        return id;
    }

    private static void asPartner(UUID org) {
        jdbc.queryForList("SELECT set_config('role', 'waylo_app', true), set_config('app.mode', 'partner', true), "
                + "set_config('app.org_ids', ?, true)", org.toString());
    }

    private static void insertSeason(UUID rate, UUID org, String from, String to) {
        jdbc.update("INSERT INTO category_rate_seasons (id, rate_id, organization_id, name, valid_from, valid_to, daily_rate) "
                + "VALUES (?, ?, ?, 'Yaz', ?, ?, 1500)", UUID.randomUUID(), rate, org, LocalDate.parse(from), LocalDate.parse(to));
    }

    private static int count(UUID rate) {
        return jdbc.queryForObject("SELECT count(*) FROM category_rate_seasons WHERE rate_id = ?", Integer.class, rate);
    }

    @Test
    void secondWriterWaitsForTheFirstAndIsRefused() throws Exception {
        UUID rate = rate("ECONOMY");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch inserted = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        try {
            Future<?> a = pool.submit(() -> tx.executeWithoutResult(s -> {
                asPartner(ORG);
                insertSeason(rate, ORG, "2027-06-01", "2027-06-30");
                inserted.countDown();
                try { release.await(10, TimeUnit.SECONDS); } catch (InterruptedException e) { throw new IllegalStateException(e); }
            }));
            assertThat(inserted.await(10, TimeUnit.SECONDS)).isTrue();
            Future<?> b = pool.submit(() -> tx.executeWithoutResult(s -> {
                asPartner(ORG);
                insertSeason(rate, ORG, "2027-06-30", "2027-07-15");
            }));
            Thread.sleep(300);
            assertThat(b.isDone()).as("b waits for the rate row lock of a").isFalse();
            release.countDown();
            a.get(10, TimeUnit.SECONDS);
            assertThatThrownBy(() -> b.get(10, TimeUnit.SECONDS)).rootCause().hasMessageContaining("SEASON_OVERLAP");
        } finally {
            pool.shutdownNow();
        }
        assertThat(count(rate)).isEqualTo(1);
    }

    @Test
    void freeRacesStoreExactlyOneSeason() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int i = 0; i < 20; i++) {
                UUID rate = rate(i % 2 == 0 ? "COMPACT" : "SUV");
                CyclicBarrier start = new CyclicBarrier(2);
                List<Future<Boolean>> runs = new ArrayList<>();
                for (String[] range : List.of(new String[] {"2027-07-01", "2027-07-20"}, new String[] {"2027-07-10", "2027-07-31"})) {
                    runs.add(pool.submit(() -> {
                        start.await(10, TimeUnit.SECONDS);
                        try {
                            tx.executeWithoutResult(s -> { asPartner(ORG); insertSeason(rate, ORG, range[0], range[1]); });
                            return true;
                        } catch (RuntimeException e) {
                            return false;
                        }
                    }));
                }
                int won = 0;
                for (Future<Boolean> f : runs) won += f.get(10, TimeUnit.SECONDS) ? 1 : 0;
                assertThat(won).isEqualTo(1);
                assertThat(count(rate)).isEqualTo(1);
                jdbc.update("DELETE FROM category_rates WHERE id = ?", rate); // cascade removes the season
                assertThat(count(rate)).isZero();
            }
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void anotherOrganizationNeitherSeesNorWritesTheSeasons() {
        UUID rate = rate("MIDSIZE");
        insertSeason(rate, ORG, "2027-09-01", "2027-09-30");
        Integer seen = tx.execute(s -> {
            asPartner(OTHER);
            return jdbc.queryForObject("SELECT count(*) FROM category_rate_seasons WHERE rate_id = ?", Integer.class, rate);
        });
        assertThat(seen).isZero();
        assertThatThrownBy(() -> tx.executeWithoutResult(s -> {
            asPartner(OTHER);
            insertSeason(rate, ORG, "2027-10-01", "2027-10-02");
        })).rootCause().hasMessageContaining("row-level security");
        Integer own = tx.execute(s -> {
            asPartner(ORG);
            return jdbc.queryForObject("SELECT count(*) FROM category_rate_seasons WHERE rate_id = ?", Integer.class, rate);
        });
        assertThat(own).isEqualTo(1);
    }

    @Test
    void priceLinesRoundTripThroughJpa() {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO rentals (id, organization_id, customer_id, vehicle_id, pickup_branch_id, return_branch_id, "
                + "category, transmission, pickup_at, return_at, chargeable_days, daily_rate, one_way_fee, total_amount, "
                + "currency, deposit_amount, driver_age, status, hold_expires_at, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, "
                + "'ECONOMY', 'MANUAL', now() + interval '1 day', now() + interval '6 day', 5, 1320, 0, 6600, 'TRY', 500, 30, "
                + "'HELD', now() + interval '1 hour', ?)", id, ORG, UUID.randomUUID(), VEHICLE, BRANCH, BRANCH, "pl-" + id);
        var em = emf.createEntityManager();
        try {
            em.getTransaction().begin();
            Rental r = em.find(Rental.class, id);
            assertThat(r.priceLines).isNull();
            Map<String, Object> a = new LinkedHashMap<>();
            a.put("days", 3);
            a.put("dailyRate", new BigDecimal("1200.00"));
            a.put("season", null);
            Map<String, Object> b = new LinkedHashMap<>();
            b.put("days", 2);
            b.put("dailyRate", new BigDecimal("1500.00"));
            b.put("season", "Yaz");
            r.priceLines = List.of(a, b);
            em.getTransaction().commit();
        } finally {
            em.close();
        }
        String json = jdbc.queryForObject("SELECT price_lines::text FROM rentals WHERE id = ?", String.class, id);
        assertThat(json).contains("\"season\": \"Yaz\"").contains("\"days\": 3");
        var em2 = emf.createEntityManager();
        try {
            Rental back = em2.find(Rental.class, id);
            assertThat(com.waylo.carrentalservice.dto.CarDtos.priceLines(back)).containsExactly(
                    new com.waylo.carrentalservice.dto.CarDtos.PriceLine(3, new BigDecimal("1200.00"), null),
                    new com.waylo.carrentalservice.dto.CarDtos.PriceLine(2, new BigDecimal("1500.00"), "Yaz"));
        } finally {
            em2.close();
        }
    }
}
