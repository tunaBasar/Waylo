package com.waylo.hotelservice.bulkprice;

import com.waylo.hotelservice.bulkprice.BulkPriceDtos.BulkPriceOperationResponse;
import com.waylo.hotelservice.bulkprice.BulkPriceDtos.BulkPricePreview;
import com.waylo.hotelservice.bulkprice.BulkPriceDtos.BulkPriceRequest;
import com.waylo.hotelservice.bulkprice.BulkPriceMath.Action;
import com.waylo.hotelservice.domain.DailyRate;
import com.waylo.hotelservice.domain.RowSource;
import com.waylo.hotelservice.exception.BusinessRuleException;
import com.waylo.hotelservice.security.HotelAccessGuard;
import com.waylo.hotelservice.tenant.TenantAwareJpaDialect;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.hibernate.jpa.HibernatePersistenceProvider;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** D123 4.2 on a real PostgreSQL: apply, undo, and undo refused with the nights changed since. */
@Testcontainers
class BulkPriceIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID ORG = UUID.randomUUID();
    static final UUID HOTEL_A = UUID.randomUUID();
    static final UUID HOTEL_B = UUID.randomUUID();
    static final UUID USER = UUID.randomUUID();
    static final Map<UUID, UUID[]> RT_PLAN = Map.of(HOTEL_A, new UUID[]{UUID.randomUUID(), UUID.randomUUID()},
            HOTEL_B, new UUID[]{UUID.randomUUID(), UUID.randomUUID()});

    static HikariDataSource dataSource;
    static AnnotationConfigApplicationContext ctx;
    static BulkPriceService service;
    static BulkRateRepository rates;

    @Configuration
    @EnableTransactionManagement
    @EnableJpaRepositories(basePackages = {"com.waylo.hotelservice.repository", "com.waylo.hotelservice.bulkprice"})
    @Import(BulkPriceService.class)
    static class Config {
        @Bean DataSource dataSource() { return dataSource; }
        @Bean Clock clock() { return Clock.systemUTC(); }
        @Bean HotelAccessGuard guard() { return Mockito.mock(HotelAccessGuard.class); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds) {
            LocalContainerEntityManagerFactoryBean f = new LocalContainerEntityManagerFactoryBean();
            f.setDataSource(ds);
            f.setPersistenceProvider(new HibernatePersistenceProvider());
            f.setPackagesToScan("com.waylo.hotelservice.domain", "com.waylo.hotelservice.bulkprice");
            f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none"));
            return f;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory emf) {
            JpaTransactionManager m = new JpaTransactionManager(emf);
            m.setJpaDialect(new TenantAwareJpaDialect());
            return m;
        }
    }

    @BeforeAll
    static void setUp() throws Exception {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(POSTGRES.getJdbcUrl());
        dataSource.setUsername(POSTGRES.getUsername());
        dataSource.setPassword(POSTGRES.getPassword());
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            for (UUID h : List.of(HOTEL_A, HOTEL_B)) {
                UUID rt = RT_PLAN.get(h)[0], plan = RT_PLAN.get(h)[1];
                s.execute("INSERT INTO hotels (id, name, city, country, address, star_rating, organization_id) VALUES ('"
                        + h + "', 'H', 'Antalya', 'TR', 'x', 3, '" + ORG + "')");
                s.execute("INSERT INTO room_types (id, hotel_id, code, name, max_adults, max_children, max_occupancy) VALUES ('"
                        + rt + "', '" + h + "', 'DBL', 'Double', 2, 0, 2)");
                s.execute("INSERT INTO rate_plans (id, hotel_id, code, name, meal_plan, cancellation_policy) VALUES ('"
                        + plan + "', '" + h + "', 'RO', 'Room only', 'ROOM_ONLY', 'NON_REFUNDABLE')");
            }
        }
        ctx = new AnnotationConfigApplicationContext(Config.class);
        service = ctx.getBean(BulkPriceService.class);
        rates = ctx.getBean(BulkRateRepository.class);
    }

    @AfterAll
    static void tearDown() {
        if (ctx != null) ctx.close();
        if (dataSource != null) dataSource.close();
    }

    private static void price(UUID hotel, LocalDate d, String amount, String source) throws Exception {
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.execute("INSERT INTO daily_rates (hotel_id, room_type_id, rate_plan_id, stay_date, occupancy, amount, currency, source) VALUES ('"
                    + hotel + "', '" + RT_PLAN.get(hotel)[0] + "', '" + RT_PLAN.get(hotel)[1] + "', '" + d + "', 2, " + amount + ", 'TRY', '" + source + "')");
        }
    }

    private static DailyRate rate(UUID hotel, LocalDate d) {
        return rates.findAll().stream().filter(r -> r.getHotelId().equals(hotel) && r.getStayDate().equals(d)).findFirst().orElseThrow();
    }

    private static BulkPriceRequest req(LocalDate from, LocalDate to, Action a, String v, int rounding) {
        return new BulkPriceRequest(List.of(HOTEL_A, HOTEL_B), List.of(), List.of(), from, to, List.of(1, 2, 3, 4, 5, 6, 7),
                a, new BigDecimal(v), rounding);
    }

    @Test
    void applyOverTwoHotelsAndUndoRestoresOldAmountsAndSource() throws Exception {
        LocalDate d = LocalDate.now().plusDays(40);
        price(HOTEL_A, d, "1000.00", "RULE");
        price(HOTEL_A, d.plusDays(1), "1200.00", "MANUAL");
        price(HOTEL_B, d, "950.00", "MANUAL");

        BulkPricePreview p = service.preview(req(d, d.plusDays(1), Action.PERCENT_UP, "10", 50));
        assertThat(p.rows()).isEqualTo(3);
        assertThat(p.nights()).isEqualTo(3);
        assertThat(p.oldMin()).isEqualByComparingTo("950");
        assertThat(p.newMax()).isEqualByComparingTo("1300"); // 1320 rounded to 50
        assertThat(p.applicable()).isTrue();

        BulkPriceOperationResponse op = service.apply(ORG, USER, req(d, d.plusDays(1), Action.PERCENT_UP, "10", 50));
        assertThat(op.changedRows()).isEqualTo(3);
        assertThat(rate(HOTEL_A, d).getAmount()).isEqualByComparingTo("1100");
        assertThat(rate(HOTEL_A, d).getSource()).isEqualTo(RowSource.MANUAL);
        assertThat(rate(HOTEL_B, d).getAmount()).isEqualByComparingTo("1050");

        service.undo(ORG, USER, op.id());
        assertThat(rate(HOTEL_A, d).getAmount()).isEqualByComparingTo("1000");
        assertThat(rate(HOTEL_A, d).getSource()).isEqualTo(RowSource.RULE);
        assertThat(rate(HOTEL_A, d.plusDays(1)).getAmount()).isEqualByComparingTo("1200");
        assertThat(rate(HOTEL_B, d).getAmount()).isEqualByComparingTo("950");
        assertThatThrownBy(() -> service.undo(ORG, USER, op.id())).hasMessageContaining("already undone");
    }

    @Test
    void undoIsRefusedAndNamesTheNightsChangedSince() throws Exception {
        LocalDate d = LocalDate.now().plusDays(80);
        price(HOTEL_A, d, "500.00", "MANUAL");
        price(HOTEL_A, d.plusDays(1), "500.00", "MANUAL");
        BulkPriceOperationResponse op = service.apply(ORG, USER, req(d, d.plusDays(1), Action.SET, "700", 0));

        DailyRate later = rate(HOTEL_A, d.plusDays(1));
        later.setAmount(new BigDecimal("750.00")); // somebody edits one night afterwards
        rates.saveAndFlush(later);

        assertThatThrownBy(() -> service.undo(ORG, USER, op.id()))
                .isInstanceOfSatisfying(BulkUndoConflictException.class, e -> {
                    assertThat(e.getNights()).hasSize(1);
                    assertThat(e.getNights().get(0).stayDate()).isEqualTo(d.plusDays(1));
                });
        // nothing was restored, not even the untouched night
        assertThat(rate(HOTEL_A, d).getAmount()).isEqualByComparingTo("700");
        assertThat(rate(HOTEL_A, d.plusDays(1)).getAmount()).isEqualByComparingTo("750");
    }

    @Test
    void weekdaysFilterAndRefusalBelowOne() throws Exception {
        LocalDate monday = LocalDate.now().plusDays(120);
        while (monday.getDayOfWeek().getValue() != 1) monday = monday.plusDays(1);
        price(HOTEL_B, monday, "100.00", "MANUAL");
        price(HOTEL_B, monday.plusDays(5), "100.00", "MANUAL"); // Saturday
        BulkPriceRequest sat = new BulkPriceRequest(List.of(HOTEL_B), List.of(), List.of(), monday, monday.plusDays(6),
                List.of(6), Action.AMOUNT_DOWN, new BigDecimal("20"), 0);
        assertThat(service.preview(sat).rows()).isEqualTo(1);
        service.apply(ORG, USER, sat);
        assertThat(rate(HOTEL_B, monday).getAmount()).isEqualByComparingTo("100");
        assertThat(rate(HOTEL_B, monday.plusDays(5)).getAmount()).isEqualByComparingTo("80");

        BulkPriceRequest tooLow = new BulkPriceRequest(List.of(HOTEL_B), List.of(), List.of(), monday, monday,
                List.of(1), Action.AMOUNT_DOWN, new BigDecimal("100"), 0);
        assertThatThrownBy(() -> service.apply(ORG, USER, tooLow)).isInstanceOf(BusinessRuleException.class);
        assertThat(rate(HOTEL_B, monday).getAmount()).isEqualByComparingTo("100");
    }
}
