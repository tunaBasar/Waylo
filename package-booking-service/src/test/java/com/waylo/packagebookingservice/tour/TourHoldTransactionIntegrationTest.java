package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.client.BusHoldClient;
import com.waylo.packagebookingservice.client.CarHoldClient;
import com.waylo.packagebookingservice.client.CheckinClient;
import com.waylo.packagebookingservice.client.CrmClient;
import com.waylo.packagebookingservice.client.FlightHoldClient;
import com.waylo.packagebookingservice.client.HotelHoldClient;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.OrderSplitRepository;
import com.waylo.packagebookingservice.repository.OrderSplitShareRepository;
import com.waylo.packagebookingservice.service.CancellationPolicyResolver;
import com.waylo.packagebookingservice.service.OrderService;
import com.waylo.packagebookingservice.service.OrderServiceImpl;
import com.waylo.packagebookingservice.service.PricingApplier;
import com.waylo.packagebookingservice.service.VoucherService;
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
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import javax.sql.DataSource;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

/**
 * DECISIONS-3112 8.3/8.4 review, real Spring transactions (JPA, @Transactional proxies) on a real PostgreSQL:
 * <ul>
 *   <li>a package (hotel + tour) whose tour hold is gone at payment: markPaid commits, the hotel stays CONFIRMED, the tour
 *   item is REFUND (a TourException must not make markPaid's transaction rollback-only);</li>
 *   <li>a payment confirming a hold while the sweep or the departure cancel releases it: the paid hold is never taken;</li>
 *   <li>the GUARANTEED update never overwrites an agency cancel committed in between.</li>
 * </ul>
 */
@Testcontainers
class TourHoldTransactionIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static HikariDataSource dataSource;
    static AnnotationConfigApplicationContext ctx;
    static JdbcTemplate jdbc;

    @Configuration
    @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses = {OrderRepository.class, TourHoldRepository.class})
    static class Config {
        @Bean DataSource dataSource() { return dataSource; }

        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds) {
            LocalContainerEntityManagerFactoryBean f = new LocalContainerEntityManagerFactoryBean();
            f.setDataSource(ds);
            f.setPersistenceProvider(new HibernatePersistenceProvider());
            f.setPackagesToScan("com.waylo.packagebookingservice.domain", "com.waylo.packagebookingservice.tour");
            f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none",
                    "hibernate.physical_naming_strategy", "org.hibernate.boot.model.naming.CamelCaseToUnderscoresNamingStrategy"));
            return f;
        }

        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory emf) { return new JpaTransactionManager(emf); }

        @Bean Clock clock() { return Clock.systemUTC(); }

        @Bean HotelHoldClient hotelHoldClient() { return mock(HotelHoldClient.class); }

        @Bean TourHoldService tourHoldService(TourRepository t, TourDepartureRepository d, TourHoldRepository h,
                                              AgencyDocumentRepository a, Clock c, PlatformTransactionManager tm) {
            return new TourHoldService(t, d, h, a, c, tm, 30);
        }

        @Bean OrderServiceImpl orderService(OrderRepository o, OrderItemRepository i, HotelHoldClient hotel,
                                            OrderSplitRepository s, OrderSplitShareRepository ss, TourHoldService tours) {
            OrderServiceImpl svc = new OrderServiceImpl(o, i, mock(OrderEventPublisher.class), hotel, mock(CarHoldClient.class),
                    mock(BusHoldClient.class), mock(FlightHoldClient.class), "", mock(PaymentEscrowClient.class),
                    mock(VoucherService.class), mock(PricingApplier.class), mock(CancellationPolicyResolver.class), s, ss,
                    mock(CrmClient.class), mock(CheckinClient.class));
            svc.setTourHoldService(tours);
            return svc;
        }
    }

    @BeforeAll
    static void start() {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(POSTGRES.getJdbcUrl());
        dataSource.setUsername(POSTGRES.getUsername());
        dataSource.setPassword(POSTGRES.getPassword());
        dataSource.setMaximumPoolSize(6);
        jdbc = new JdbcTemplate(dataSource);
        ctx = new AnnotationConfigApplicationContext(Config.class);
    }

    @AfterAll
    static void stop() {
        if (ctx != null) ctx.close();
        if (dataSource != null) dataSource.close();
    }

    /** A published tour, a departure in 40 days with min 2 people, and a hold of one place in the given status. */
    record Fixture(UUID tour, UUID departure, UUID hold, UUID order) { }

    static Fixture fixture(String holdStatus, Integer minPeople) {
        UUID tour = UUID.randomUUID(), dep = UUID.randomUUID(), hold = UUID.randomUUID(), order = UUID.randomUUID();
        jdbc.update("INSERT INTO tours (id, organization_id, agency_name, status, title, summary, departure_city, days, nights,"
                + " price_adult, created_by, created_at, updated_at) VALUES (?, ?, 'Acente', 'PUBLISHED', 'Kapadokya turu',"
                + " 'İki gün Kapadokya', 'İstanbul', 2, 1, 1000, ?, now(), now())", tour, UUID.randomUUID(), UUID.randomUUID());
        jdbc.update("INSERT INTO tour_departures (id, tour_id, start_date, start_time, capacity, taken, state, min_people)"
                + " VALUES (?, ?, current_date + 40, '08:00', 10, 1, 'OPEN', ?)", dep, tour, minPeople);
        jdbc.update("INSERT INTO tour_holds (id, departure_id, tour_id, organization_id, order_id, customer_id, idempotency_key,"
                + " places, adults, children, total_amount, currency, passengers_json, status, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?,"
                + " 1, 1, 0, 1000, 'TRY', '[]', ?, now() - interval '1 hour')", hold, dep, tour, UUID.randomUUID(), order,
                UUID.randomUUID(), "k-" + hold, holdStatus);
        return new Fixture(tour, dep, hold, order);
    }

    static String holdStatus(UUID hold) {
        return jdbc.queryForObject("SELECT status FROM tour_holds WHERE id = ?", String.class, hold);
    }

    static int taken(UUID dep) {
        return jdbc.queryForObject("SELECT taken FROM tour_departures WHERE id = ?", Integer.class, dep);
    }

    @Test
    void packageWithAGoneTourHold_hotelStaysConfirmed_tourItemIsRefunded() {
        Fixture f = fixture("RELEASED", null);
        UUID hotelItem = UUID.randomUUID(), tourItem = UUID.randomUUID();
        jdbc.update("INSERT INTO orders (id, customer_id, status, currency, total_amount) VALUES (?, ?, 'PENDING', 'TRY', 3700)",
                f.order(), UUID.randomUUID());
        jdbc.update("INSERT INTO order_items (id, order_id, vertical, product_ref, fulfillment_ref, description, unit_amount,"
                + " quantity, currency) VALUES (?, ?, 'HOTEL', ?, ?, 'Otel', 2700, 1, 'TRY')", hotelItem, f.order(),
                UUID.randomUUID(), UUID.randomUUID());
        jdbc.update("INSERT INTO order_items (id, order_id, vertical, product_ref, fulfillment_ref, description, unit_amount,"
                + " quantity, currency) VALUES (?, ?, 'TOUR', ?, ?, 'Kapadokya', 1000, 1, 'TRY')", tourItem, f.order(),
                f.departure(), f.hold());

        ctx.getBean(OrderService.class).markPaid(f.order()); // no UnexpectedRollbackException

        assertThat(jdbc.queryForObject("SELECT status FROM orders WHERE id = ?", String.class, f.order())).isEqualTo("CONFIRMED");
        assertThat(jdbc.queryForMap("SELECT cancel_outcome, refund_amount FROM order_items WHERE id = ?", tourItem))
                .containsEntry("cancel_outcome", "REFUND");
        assertThat(jdbc.queryForObject("SELECT cancel_outcome FROM order_items WHERE id = ?", String.class, hotelItem)).isNull();
        assertThat(holdStatus(f.hold())).isEqualTo("RELEASED");
        assertThat(taken(f.departure())).isEqualTo(1); // a released hold gives nothing back twice
    }

    @Test
    void goneHoldAtConfirm_is422() {
        Fixture f = fixture("RELEASED", null);
        try {
            ctx.getBean(TourHoldService.class).confirm(f.hold());
        } catch (TourException e) {
            assertThat(e.getStatus()).isEqualTo(422);
            assertThat(e.getCode()).isEqualTo("TOUR_HOLD_GONE");
            return;
        }
        throw new AssertionError("confirm of a released hold must fail");
    }

    /** Payment confirms (transaction still open) while the sweep releases the expired hold: the paid place stays. */
    @Test
    void confirmVersusSweep_paidHoldIsNeverReleased() throws Exception {
        Fixture f = fixture("HELD", null);
        TourHoldService holds = ctx.getBean(TourHoldService.class);
        TransactionTemplate tx = new TransactionTemplate(ctx.getBean(PlatformTransactionManager.class));
        CountDownLatch confirmed = new CountDownLatch(1);
        CountDownLatch sweepStarted = new CountDownLatch(1);
        CompletableFuture<Void> payment = CompletableFuture.runAsync(() -> tx.executeWithoutResult(s -> {
            holds.confirm(f.hold());
            confirmed.countDown();
            try {
                sweepStarted.await(5, TimeUnit.SECONDS);
                Thread.sleep(300); // the sweep's UPDATE waits on the row lock meanwhile
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }));
        confirmed.await(5, TimeUnit.SECONDS);
        CompletableFuture<Boolean> sweep = CompletableFuture.supplyAsync(() -> {
            sweepStarted.countDown();
            return holds.releaseExpired(f.hold(), java.time.Instant.now());
        });
        payment.get(10, TimeUnit.SECONDS);
        assertThat(sweep.get(10, TimeUnit.SECONDS)).isFalse();
        assertThat(holdStatus(f.hold())).isEqualTo("CONFIRMED");
        assertThat(taken(f.departure())).isEqualTo(1);
    }

    /** The departure cancel's unpaid branch meets a payment: 0 rows, it reads again and refunds on the seller path. */
    @Test
    void departureCancelVersusPayment_paidHoldTakesTheRefundPath() throws Exception {
        Fixture f = fixture("HELD", null);
        UUID tourItem = UUID.randomUUID();
        jdbc.update("INSERT INTO orders (id, customer_id, status, currency, total_amount) VALUES (?, ?, 'CONFIRMED', 'TRY', 1000)",
                f.order(), UUID.randomUUID());
        jdbc.update("INSERT INTO order_items (id, order_id, vertical, product_ref, fulfillment_ref, description, unit_amount,"
                + " quantity, currency) VALUES (?, ?, 'TOUR', ?, ?, 'Kapadokya', 1000, 1, 'TRY')", tourItem, f.order(),
                f.departure(), f.hold());
        TourHoldService holds = ctx.getBean(TourHoldService.class);
        OrderService orders = mock(OrderService.class);
        doAnswer(i -> jdbc.update("UPDATE order_items SET cancel_outcome = 'REFUND', refund_amount = 1000 WHERE id = ?", tourItem))
                .when(orders).agencyCancelTour(eq(f.order()), any(), any());
        PlatformTransactionManager tm = ctx.getBean(PlatformTransactionManager.class);
        TourDepartureCancelService cancel = new TourDepartureCancelService(mock(TourService.class), ctx.getBean(TourRepository.class),
                ctx.getBean(TourDepartureRepository.class), ctx.getBean(TourHoldRepository.class), holds, orders,
                ctx.getBean(OrderItemRepository.class), tm, Clock.systemUTC());
        jdbc.update("UPDATE tour_departures SET state = 'CANCELLED', cancel_reason = 'Yetersiz katılım' WHERE id = ?", f.departure());
        // the payment confirmed just before the cancel was committed (the hold is CONFIRMED, the list said HELD)
        jdbc.update("UPDATE tour_holds SET status = 'CONFIRMED' WHERE id = ?", f.hold());

        assertThat(cancel.process(f.hold())).isEqualTo(TourDepartureCancelService.Step.REFUNDED);
        verify(orders).agencyCancelTour(eq(f.order()), eq(List.of(f.hold())), any());
        assertThat(holdStatus(f.hold())).isEqualTo("RELEASED");
        assertThat(taken(f.departure())).isZero();
        // collected = refunded + held + released
        assertThat(jdbc.queryForObject("SELECT refund_amount FROM order_items WHERE id = ?", java.math.BigDecimal.class, tourItem))
                .isEqualByComparingTo("1000");
    }

    /** A failed refund is retried by the job with a pause; a 422 ends it. */
    @Test
    void refundJob_retriesAnOutage_andStopsOnAFinalAnswer() {
        Fixture f = fixture("CONFIRMED", null);
        jdbc.update("UPDATE tour_departures SET state = 'CANCELLED', cancel_reason = 'Yetersiz katılım' WHERE id = ?", f.departure());
        OrderService orders = mock(OrderService.class);
        org.mockito.Mockito.doThrow(new RuntimeException("payment down"))
                .doThrow(new com.waylo.packagebookingservice.exception.BusinessRuleException("X", "final"))
                .when(orders).agencyCancelTour(any(), any(), any());
        TourDepartureCancelService cancel = new TourDepartureCancelService(mock(TourService.class), ctx.getBean(TourRepository.class),
                ctx.getBean(TourDepartureRepository.class), ctx.getBean(TourHoldRepository.class),
                ctx.getBean(TourHoldService.class), orders, ctx.getBean(OrderItemRepository.class),
                ctx.getBean(PlatformTransactionManager.class), Clock.systemUTC());
        assertThat(cancel.process(f.hold())).isEqualTo(TourDepartureCancelService.Step.RETRY);
        assertThat(ctx.getBean(TourHoldRepository.class).findRefundDue(java.time.Instant.now(), 100)).doesNotContain(f.hold());
        assertThat(ctx.getBean(TourHoldRepository.class).findRefundDue(java.time.Instant.now().plusSeconds(60), 100)).contains(f.hold());
        assertThat(ctx.getBean(TourHoldRepository.class).countRefundsRunning(f.departure())).isEqualTo(1);
        assertThat(cancel.process(f.hold())).isEqualTo(TourDepartureCancelService.Step.FINAL);
        assertThat(ctx.getBean(TourHoldRepository.class).countRefundsRunning(f.departure())).isZero();
        assertThat(holdStatus(f.hold())).isEqualTo("CONFIRMED"); // no refund, no place back: operations decides
    }

    /** The agency cancels (row locked, not committed yet) while a payment reaches the minimum: CANCELLED wins. */
    @Test
    void guaranteeVersusAgencyCancel_cancelIsNeverOverwritten() throws Exception {
        Fixture f = fixture("HELD", 1);
        TourHoldService holds = ctx.getBean(TourHoldService.class);
        TourDepartureRepository deps = ctx.getBean(TourDepartureRepository.class);
        TransactionTemplate tx = new TransactionTemplate(ctx.getBean(PlatformTransactionManager.class));
        CountDownLatch locked = new CountDownLatch(1);
        CompletableFuture<Void> agency = CompletableFuture.runAsync(() -> tx.executeWithoutResult(s -> {
            TourDeparture d = deps.lockById(f.departure()).orElseThrow();
            locked.countDown();
            try {
                Thread.sleep(500); // the payment's GUARANTEE update waits on the row lock
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            d.state = TourDeparture.State.CANCELLED;
            d.updatedAt = java.time.Instant.now();
            deps.save(d);
        }));
        locked.await(5, TimeUnit.SECONDS);
        CompletableFuture<Void> payment = CompletableFuture.runAsync(() -> holds.confirm(f.hold()));
        agency.get(10, TimeUnit.SECONDS);
        payment.get(10, TimeUnit.SECONDS);
        assertThat(jdbc.queryForObject("SELECT state FROM tour_departures WHERE id = ?", String.class, f.departure()))
                .isEqualTo("CANCELLED");
        // the paid hold of the cancelled departure is the refund job's work
        assertThat(ctx.getBean(TourHoldRepository.class).countRefundsRunning(f.departure())).isEqualTo(1);
    }

    @Test
    void guarantee_whenTheMinimumIsReached() {
        Fixture f = fixture("HELD", 1);
        ctx.getBean(TourHoldService.class).confirm(f.hold());
        assertThat(jdbc.queryForObject("SELECT state FROM tour_departures WHERE id = ?", String.class, f.departure()))
                .isEqualTo("GUARANTEED");
    }

    @Test
    void departureFacts_readLive_inOneQuery() {
        Fixture f = fixture("CONFIRMED", 20);
        var facts = ctx.getBean(TourHoldService.class).departureFacts(List.of(f.hold(), UUID.randomUUID()));
        assertThat(facts).hasSize(1); // an unknown hold is simply missing
        var d = facts.get(f.hold());
        assertThat(d.minPeople()).isEqualTo(20);
        assertThat(d.sold()).isEqualTo(1);
        assertThat(d.state()).isEqualTo("OPEN");
        assertThat(d.decisionDate()).isEqualTo(java.time.LocalDate.now().plusDays(40 - 20));
        jdbc.update("UPDATE tour_departures SET state = 'GUARANTEED' WHERE id = ?", f.departure());
        assertThat(ctx.getBean(TourHoldService.class).departureFacts(List.of(f.hold())).get(f.hold()).state()).isEqualTo("GUARANTEED");
        assertThat(ctx.getBean(TourHoldService.class).departureFacts(List.of())).isEmpty();
    }
}
