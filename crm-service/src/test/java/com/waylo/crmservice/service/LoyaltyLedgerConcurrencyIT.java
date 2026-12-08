package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.Customer;
import com.waylo.crmservice.domain.LoyaltyTransaction;
import com.waylo.crmservice.repository.CustomerRepository;
import com.waylo.crmservice.repository.LoyaltyTransactionRepository;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.testcontainers.containers.PostgreSQLContainer;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * LOYALTY-CONTRACT.md 1 under concurrent calls, driving the real LoyaltyLedger bean (transactional proxy, Spring Data
 * repositories, Hibernate, PESSIMISTIC_WRITE) against Postgres with the real Flyway schema. A minimal JPA slice is built
 * by hand (no Kafka/Eureka/Redis); no test-level transaction, so every call commits on its own. 20 threads are released
 * together by a latch.
 */
class LoyaltyLedgerConcurrencyIT {

    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");
    static AnnotationConfigApplicationContext ctx;
    static LoyaltyLedger ledger;
    static CustomerRepository customers;
    static LoyaltyTransactionRepository txs;
    static JdbcTemplate jdbc;

    @Configuration
    @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses = CustomerRepository.class,
            includeFilters = @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE,
                    classes = { CustomerRepository.class, LoyaltyTransactionRepository.class }))
    @Import(LoyaltyLedger.class)
    static class Slice {
        @Bean DataSource dataSource() {
            return new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        }

        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds) {
            LocalContainerEntityManagerFactoryBean f = new LocalContainerEntityManagerFactoryBean();
            f.setDataSource(ds);
            f.setPackagesToScan(Customer.class.getPackageName());
            f.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            Properties p = new Properties();
            p.setProperty("hibernate.hbm2ddl.auto", "none");
            f.setJpaProperties(p);
            return f;
        }

        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory emf) {
            return new JpaTransactionManager(emf);
        }
    }

    @BeforeAll
    static void start() {
        POSTGRES.start();
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        ctx = new AnnotationConfigApplicationContext(Slice.class);
        ledger = ctx.getBean(LoyaltyLedger.class);
        customers = ctx.getBean(CustomerRepository.class);
        txs = ctx.getBean(LoyaltyTransactionRepository.class);
        jdbc = new JdbcTemplate(ctx.getBean(DataSource.class));
    }

    @AfterAll
    static void stop() {
        if (ctx != null) ctx.close();
        POSTGRES.stop();
    }

    private static UUID customer(int points) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO customers (id, first_name, last_name, email, loyalty_points) VALUES (?, 'A', 'B', ?, ?)",
                id, id + "@example.test", points);
        return id;
    }

    private static int ledgerSum(UUID cid) {
        Integer s = jdbc.queryForObject("SELECT coalesce(sum(points), 0) FROM loyalty_transactions WHERE customer_id = ?", Integer.class, cid);
        return s == null ? 0 : s;
    }

    /** Runs the call on 20 threads released together; returns how many succeeded (an exception counts as a refusal). */
    private static int race(Callable<Object> call) throws Exception {
        int n = 20;
        ExecutorService pool = Executors.newFixedThreadPool(n);
        CountDownLatch ready = new CountDownLatch(n), go = new CountDownLatch(1);
        try {
            List<Future<Boolean>> fs = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                fs.add(pool.submit(() -> {
                    ready.countDown();
                    go.await();
                    try { call.call(); return true; } catch (RuntimeException e) { return false; }
                }));
            }
            ready.await();
            go.countDown();
            int ok = 0;
            for (Future<Boolean> f : fs) if (f.get()) ok++;
            return ok;
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void sameOrderHoldFromTwentyCallers_isBookedOnce() throws Exception {
        UUID cid = customer(10_000);
        UUID order = UUID.randomUUID();
        race(() -> ledger.hold(cid, order, 1_000, new BigDecimal("1000"), "TRY"));
        Customer c = customers.findById(cid).orElseThrow();
        assertThat(c.getLoyaltyPoints()).isEqualTo(9_000);
        assertThat(c.getHeldPoints()).isEqualTo(1_000);
        assertThat(txs.findByOrderIdOrderByCreatedAtAsc(order)).hasSize(1);
        assertThat(10_000 + ledgerSum(cid)).isEqualTo(c.getLoyaltyPoints());
    }

    @Test
    void parallelHoldsOnDifferentOrders_neverOverspend() throws Exception {
        UUID cid = customer(5_000);
        int booked = race(() -> ledger.hold(cid, UUID.randomUUID(), 1_000, new BigDecimal("1000"), "TRY"));
        Customer c = customers.findById(cid).orElseThrow();
        assertThat(booked).isEqualTo(5);
        assertThat(c.getLoyaltyPoints()).isZero();
        assertThat(c.getHeldPoints()).isEqualTo(5_000);
        assertThat(5_000 + ledgerSum(cid)).isEqualTo(c.getLoyaltyPoints());
    }

    @Test
    void parallelEarnAndReversal_keepBalanceEqualToLedger() throws Exception {
        UUID cid = customer(0);
        UUID item = UUID.randomUUID();
        race(() -> ledger.earn(cid, UUID.randomUUID(), item, 980));
        race(() -> ledger.reverse(item));
        Customer c = customers.findById(cid).orElseThrow();
        assertThat(c.getLoyaltyPoints()).isZero();
        assertThat(txs.findAll().stream().filter(t -> item.equals(t.getOrderItemId())).map(LoyaltyTransaction::getType))
                .containsExactlyInAnyOrder(LoyaltyTransaction.Type.EARN, LoyaltyTransaction.Type.REVERSAL);
        assertThat(ledgerSum(cid)).isEqualTo(c.getLoyaltyPoints());
    }

    @Test
    void sameAdjustmentKey_isBookedOnce() throws Exception {
        UUID cid = customer(0);
        race(() -> ledger.adjust(cid, 500, "Şikâyet telafisi", "admin", "req-" + cid));
        assertThat(customers.findById(cid).orElseThrow().getLoyaltyPoints()).isEqualTo(500);
        assertThat(ledgerSum(cid)).isEqualTo(500);
    }

    @Test
    void schemaRejectsANegativeBalance() {
        UUID cid = customer(100);
        assertThatThrownBy(() -> jdbc.update("UPDATE customers SET loyalty_points = -1 WHERE id = ?", cid))
                .isInstanceOf(org.springframework.dao.DataAccessException.class);
    }
}
