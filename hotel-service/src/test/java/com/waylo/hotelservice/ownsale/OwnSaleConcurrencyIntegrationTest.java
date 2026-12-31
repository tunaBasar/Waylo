package com.waylo.hotelservice.ownsale;

import com.waylo.hotelservice.domain.DailyInventory;
import com.waylo.hotelservice.dto.HotelHoldRequest;
import com.waylo.hotelservice.dto.InventoryUpdateItem;
import com.waylo.hotelservice.dto.InventoryUpdateRequest;
import com.waylo.hotelservice.exception.BusinessRuleException;
import com.waylo.hotelservice.ownsale.OwnSaleDtos.OwnSaleRequest;
import com.waylo.hotelservice.ownsale.OwnSaleDtos.OwnSaleResponse;
import com.waylo.hotelservice.repository.DailyInventoryRepository;
import com.waylo.hotelservice.service.HotelHoldService;
import com.waylo.hotelservice.service.HotelHoldServiceImpl;
import com.waylo.hotelservice.service.InventoryService;
import com.waylo.hotelservice.service.InventoryServiceImpl;
import com.waylo.hotelservice.tenant.TenantAwareJpaDialect;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.hibernate.jpa.HibernatePersistenceProvider;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.context.support.PropertySourcesPlaceholderConfigurer;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * D123 4.1 on a real PostgreSQL (own container, like the other *IntegrationTest classes): the real HotelHoldServiceImpl,
 * OwnSaleService and InventoryServiceImpl with real transactions, row locks and the RLS dialect.
 */
@Testcontainers
class OwnSaleConcurrencyIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID ORG = UUID.randomUUID();
    static final UUID HOTEL = UUID.randomUUID();
    static final UUID ROOM_TYPE = UUID.randomUUID();
    static final UUID RATE_PLAN = UUID.randomUUID();
    static final UUID USER = UUID.randomUUID();

    static HikariDataSource dataSource;
    static AnnotationConfigApplicationContext ctx;
    static HotelHoldService holds;
    static OwnSaleService ownSales;
    static InventoryService inventory;
    static DailyInventoryRepository inventoryRepository;

    @Configuration
    @EnableTransactionManagement
    @EnableJpaRepositories(basePackages = {"com.waylo.hotelservice.repository", "com.waylo.hotelservice.ownsale"})
    @Import({HotelHoldServiceImpl.class, OwnSaleService.class, InventoryServiceImpl.class})
    static class Config {
        @Bean static PropertySourcesPlaceholderConfigurer placeholders() { return new PropertySourcesPlaceholderConfigurer(); }
        @Bean DataSource dataSource() { return dataSource; }
        @Bean Clock clock() { return Clock.systemUTC(); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds) {
            LocalContainerEntityManagerFactoryBean f = new LocalContainerEntityManagerFactoryBean();
            f.setDataSource(ds);
            f.setPersistenceProvider(new HibernatePersistenceProvider());
            f.setPackagesToScan("com.waylo.hotelservice.domain", "com.waylo.hotelservice.ownsale");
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
        dataSource.setMaximumPoolSize(6);
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.execute("INSERT INTO hotels (id, name, city, country, address, star_rating, organization_id, publication_status, published_at) "
                    + "VALUES ('" + HOTEL + "', 'H', 'Antalya', 'TR', 'x', 3, '" + ORG + "', 'PUBLISHED', NOW())");
            s.execute("INSERT INTO room_types (id, hotel_id, code, name, max_adults, max_children, max_occupancy) VALUES ('"
                    + ROOM_TYPE + "', '" + HOTEL + "', 'DBL', 'Double', 2, 0, 2)");
            s.execute("INSERT INTO rate_plans (id, hotel_id, code, name, meal_plan, cancellation_policy) VALUES ('"
                    + RATE_PLAN + "', '" + HOTEL + "', 'RO', 'Room only', 'ROOM_ONLY', 'NON_REFUNDABLE')");
        }
        ctx = new AnnotationConfigApplicationContext(Config.class);
        holds = ctx.getBean(HotelHoldService.class);
        ownSales = ctx.getBean(OwnSaleService.class);
        inventory = ctx.getBean(InventoryService.class);
        inventoryRepository = ctx.getBean(DailyInventoryRepository.class);
    }

    @AfterAll
    static void tearDown() {
        if (ctx != null) ctx.close();
        if (dataSource != null) dataSource.close();
    }

    private static void night(LocalDate d, int allotment) throws Exception {
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.execute("INSERT INTO daily_inventory (id, hotel_id, room_type_id, stay_date, allotment) VALUES (gen_random_uuid(), '"
                    + HOTEL + "', '" + ROOM_TYPE + "', '" + d + "', " + allotment + ")");
        }
    }

    private static UUID quote(LocalDate checkIn, LocalDate checkOut) throws Exception {
        UUID id = UUID.randomUUID();
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.execute("INSERT INTO hotel_quotes (id, hotel_id, room_type_id, rate_plan_id, check_in, check_out, rooms, adults, "
                    + "occupancy, currency, total_amount, meal_plan, cancellation_policy, room_type_code, room_type_name, "
                    + "rate_plan_code, rate_plan_name, expires_at, principal_user_id) VALUES ('" + id + "', '" + HOTEL + "', '"
                    + ROOM_TYPE + "', '" + RATE_PLAN + "', '" + checkIn + "', '" + checkOut + "', 1, 2, 2, 'TRY', 1000, "
                    + "'ROOM_ONLY', 'NON_REFUNDABLE', 'DBL', 'Double', 'RO', 'Room only', NOW() + INTERVAL '1 hour', '" + USER + "')");
            for (LocalDate d = checkIn; d.isBefore(checkOut); d = d.plusDays(1)) {
                s.execute("INSERT INTO hotel_quote_nights (id, quote_id, stay_date, amount, currency) VALUES (gen_random_uuid(), '"
                        + id + "', '" + d + "', 1000, 'TRY')");
            }
        }
        return id;
    }

    private static DailyInventory row(LocalDate d) {
        return inventoryRepository.findByHotelIdAndRoomTypeIdAndStayDateBetween(HOTEL, ROOM_TYPE, d, d).get(0);
    }

    private static OwnSaleRequest sale(LocalDate in, LocalDate out, int rooms) {
        return new OwnSaleRequest(ROOM_TYPE, in, out, rooms, "Ayşe Yılmaz", null);
    }

    @Test
    void lastRoomOwnSaleAndCustomerHoldAtTheSameMomentExactlyOneWins() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int round = 0; round < 15; round++) {
                LocalDate d = LocalDate.now().plusDays(30 + round);
                night(d, 1);
                UUID quoteId = quote(d, d.plusDays(1));
                CyclicBarrier start = new CyclicBarrier(2);
                Future<Boolean> hold = pool.submit(() -> {
                    start.await();
                    try {
                        holds.hold(new HotelHoldRequest(quoteId, "k-" + quoteId, USER, null));
                        return true;
                    } catch (BusinessRuleException e) {
                        assertThat(e.getRuleCode()).isEqualTo("INVENTORY_UNAVAILABLE");
                        return false;
                    }
                });
                Future<Boolean> own = pool.submit(() -> {
                    start.await();
                    try {
                        ownSales.create(HOTEL, USER, sale(d, d.plusDays(1), 1));
                        return true;
                    } catch (BusinessRuleException e) {
                        assertThat(e.getRuleCode()).isEqualTo("OWN_SALE_NO_ROOM");
                        assertThat(e.getMessage()).contains(d.toString());
                        return false;
                    }
                });
                boolean holdWon = hold.get(30, TimeUnit.SECONDS);
                boolean ownWon = own.get(30, TimeUnit.SECONDS);
                assertThat(holdWon ^ ownWon).as("round %d: exactly one wins", round).isTrue();
                DailyInventory r = row(d);
                assertThat(r.getHeld() + r.getOwnSold()).isEqualTo(1);
                assertThat(r.getAvailable()).isZero();
            }
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void ownSaleIsAtomicAndRefusedWithTheFirstMissingDay() throws Exception {
        LocalDate d = LocalDate.now().plusDays(100);
        night(d, 2);
        night(d.plusDays(1), 1);
        night(d.plusDays(2), 1);
        UUID quoteId = quote(d.plusDays(1), d.plusDays(2));
        holds.hold(new HotelHoldRequest(quoteId, "k-" + quoteId, USER, null)); // Waylo sold the 2nd night

        assertThatThrownBy(() -> ownSales.create(HOTEL, USER, sale(d, d.plusDays(3), 1)))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining(d.plusDays(1).toString());
        assertThat(row(d).getOwnSold()).isZero(); // nothing booked on the free first night either
        assertThat(row(d.plusDays(2)).getOwnSold()).isZero();

        // a missing inventory row counts as no room
        assertThatThrownBy(() -> ownSales.create(HOTEL, USER, sale(d.plusDays(2), d.plusDays(4), 1)))
                .hasMessageContaining(d.plusDays(3).toString());
    }

    @Test
    void allotmentAndOutOfServiceCannotGoBelowOwnSoldAndTakeBackFreesTheRooms() throws Exception {
        LocalDate d = LocalDate.now().plusDays(200);
        night(d, 3);
        night(d.plusDays(1), 3);
        OwnSaleResponse s = ownSales.create(HOTEL, USER, sale(d, d.plusDays(2), 2));
        assertThat(row(d).getOwnSold()).isEqualTo(2);
        assertThat(row(d.plusDays(1)).getAvailable()).isEqualTo(1);

        assertThatThrownBy(() -> inventory.updateInventory(HOTEL, USER, new InventoryUpdateRequest("lower",
                List.of(new InventoryUpdateItem(ROOM_TYPE, d, 1, null, null, null)))))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("ownSold");
        assertThatThrownBy(() -> inventory.updateInventory(HOTEL, USER, new InventoryUpdateRequest("oos",
                List.of(new InventoryUpdateItem(ROOM_TYPE, d, null, 2, null, null)))))
                .isInstanceOf(BusinessRuleException.class);
        assertThat(row(d).getAllotment()).isEqualTo(3);

        ownSales.cancel(HOTEL, USER, s.id());
        assertThat(row(d).getOwnSold()).isZero();
        assertThat(row(d.plusDays(1)).getAvailable()).isEqualTo(3);
        assertThatThrownBy(() -> ownSales.cancel(HOTEL, USER, s.id()))
                .hasMessageContaining("already taken back");
    }
}
