package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.Voucher;
import com.waylo.packagebookingservice.domain.VoucherStatus;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.VoucherRepository;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.hibernate.jpa.HibernatePersistenceProvider;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.data.jpa.repository.support.JpaRepositoryFactory;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * DECISIONS-3112 1.2 on a real PostgreSQL: a QR scan and a cancel of the same car at the same moment meet on one row lock
 * (voucher, then item). Either the car is picked up with the money HELD and the cancel refused, or the cancel refunded
 * and voided the voucher and the scan is refused. Never both. The two threads run the same repository locks the services
 * use (VoucherRedemptionService.doRedeem, CarPickupGuard.lockAndRequireNotPickedUp).
 */
@Testcontainers
class CarScanCancelRaceIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static HikariDataSource dataSource;
    static EntityManagerFactory emf;

    @BeforeAll
    static void setUp() {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(POSTGRES.getJdbcUrl());
        dataSource.setUsername(POSTGRES.getUsername());
        dataSource.setPassword(POSTGRES.getPassword());
        dataSource.setMaximumPoolSize(4);
        LocalContainerEntityManagerFactoryBean factory = new LocalContainerEntityManagerFactoryBean();
        factory.setDataSource(dataSource);
        factory.setPersistenceProvider(new HibernatePersistenceProvider());
        factory.setPackagesToScan("com.waylo.packagebookingservice.domain");
        factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none"));
        factory.afterPropertiesSet();
        emf = factory.getObject();
    }

    @AfterAll
    static void tearDown() {
        if (emf != null) emf.close();
        if (dataSource != null) dataSource.close();
    }

    record Ids(UUID item, UUID voucher) { }

    static Ids insertCar() throws Exception {
        UUID order = UUID.randomUUID();
        UUID item = UUID.randomUUID();
        UUID voucher = UUID.randomUUID();
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.execute("INSERT INTO orders (id, customer_id, status, currency, total_amount) VALUES ('" + order + "', '"
                    + UUID.randomUUID() + "', 'CONFIRMED', 'TRY', 3000)");
            s.execute("INSERT INTO order_items (id, order_id, vertical, product_ref, fulfillment_ref, description, unit_amount,"
                    + " quantity, currency) VALUES ('" + item + "', '" + order + "', 'CAR', '" + UUID.randomUUID() + "', '"
                    + UUID.randomUUID() + "', 'Fiat Egea', 3000, 1, 'TRY')");
            s.execute("INSERT INTO vouchers (id, order_item_id, code_hash, status, valid_from, valid_until) VALUES ('" + voucher
                    + "', '" + item + "', 'h', 'ACTIVE', now() - interval '1 hour', now() + interval '1 day')");
        }
        return new Ids(item, voucher);
    }

    /** The scan: voucher lock, still ACTIVE, item lock, remote pickup, mark. */
    static String scan(Ids ids, CountDownLatch locked, long holdMs) {
        EntityManager em = emf.createEntityManager();
        var tx = em.getTransaction();
        try {
            tx.begin();
            JpaRepositoryFactory f = new JpaRepositoryFactory(em);
            VoucherRepository vouchers = f.getRepository(VoucherRepository.class);
            OrderItemRepository items = f.getRepository(OrderItemRepository.class);
            Voucher v = vouchers.findByIdForUpdate(ids.voucher()).orElseThrow();
            if (v.getStatus() != VoucherStatus.ACTIVE) {
                tx.rollback();
                return "SCAN_REFUSED_" + v.getStatus();
            }
            items.lockItem(ids.item());
            locked.countDown();
            Thread.sleep(holdMs); // the remote pickup call of car-rental-service
            OrderItem item = items.findById(ids.item()).orElseThrow();
            item.setPickedUpAt(Instant.now());
            v.setStatus(VoucherStatus.REDEEMED);
            v.setRedeemedAt(Instant.now());
            tx.commit();
            return "PICKED_UP";
        } catch (Exception e) {
            if (tx.isActive()) tx.rollback();
            return "SCAN_ERROR " + e;
        } finally {
            em.close();
        }
    }

    /** The item cancel: item read first (may be stale), then the guard's locks, remote escrow cancel, mark and void. */
    static String cancel(Ids ids, CountDownLatch locked, long holdMs, CountDownLatch readDone) {
        EntityManager em = emf.createEntityManager();
        var tx = em.getTransaction();
        try {
            tx.begin();
            OrderItemRepository items = new JpaRepositoryFactory(em).getRepository(OrderItemRepository.class);
            OrderItem item = items.findById(ids.item()).orElseThrow();
            if (readDone != null) readDone.countDown();
            if (locked != null) locked.await(5, TimeUnit.SECONDS);
            try {
                CarPickupGuard.lockAndRequireNotPickedUp(items, List.of(item));
            } catch (BusinessRuleException refused) {
                tx.rollback();
                return refused.getRuleCode();
            }
            Thread.sleep(holdMs); // the remote escrow cancel of payment-service
            item.setCancelOutcome("REFUND");
            em.createNativeQuery("UPDATE vouchers SET status = 'VOID' WHERE order_item_id = :id").setParameter("id", ids.item())
                    .executeUpdate();
            tx.commit();
            return "REFUNDED";
        } catch (Exception e) {
            if (tx.isActive()) tx.rollback();
            return "CANCEL_ERROR " + e;
        } finally {
            em.close();
        }
    }

    static String[] row(Ids ids) throws Exception {
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement();
             ResultSet r = s.executeQuery("SELECT i.picked_up_at IS NOT NULL, i.cancel_outcome, v.status FROM order_items i "
                     + "JOIN vouchers v ON v.order_item_id = i.id WHERE i.id = '" + ids.item() + "'")) {
            r.next();
            return new String[] {String.valueOf(r.getBoolean(1)), r.getString(2), r.getString(3)};
        }
    }

    @Test
    void scanFirst_cancelWaitsAndIsRefused_evenWithAStaleItem() throws Exception {
        Ids ids = insertCar();
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch cancelRead = new CountDownLatch(1);
        CountDownLatch scanLocked = new CountDownLatch(1);
        // the cancel reads the item before the scan starts (pickedUpAt still null in its persistence context)
        Future<String> c = pool.submit(() -> cancel(ids, scanLocked, 50, cancelRead));
        cancelRead.await(5, TimeUnit.SECONDS);
        Future<String> s = pool.submit(() -> scan(ids, scanLocked, 400));
        assertThat(s.get(10, TimeUnit.SECONDS)).isEqualTo("PICKED_UP");
        assertThat(c.get(10, TimeUnit.SECONDS)).isEqualTo("RENTAL_PICKED_UP");
        assertThat(row(ids)).containsExactly("true", null, "REDEEMED");
        pool.shutdown();
    }

    @Test
    void cancelFirst_scanWaitsAndIsRefused() throws Exception {
        Ids ids = insertCar();
        ExecutorService pool = Executors.newFixedThreadPool(2);
        Future<String> c = pool.submit(() -> cancel(ids, null, 400, null));
        Thread.sleep(150); // the cancel holds voucher and item now
        Future<String> s = pool.submit(() -> scan(ids, new CountDownLatch(1), 0));
        assertThat(c.get(10, TimeUnit.SECONDS)).isEqualTo("REFUNDED");
        assertThat(s.get(10, TimeUnit.SECONDS)).isEqualTo("SCAN_REFUSED_VOID");
        assertThat(row(ids)).containsExactly("false", "REFUND", "VOID");
        pool.shutdown();
    }

    @Test
    void manyRaces_neverBoth() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        for (int i = 0; i < 20; i++) {
            Ids ids = insertCar();
            CountDownLatch go = new CountDownLatch(1);
            Future<String> s = pool.submit(() -> { go.await(); return scan(ids, new CountDownLatch(1), 5); });
            Future<String> c = pool.submit(() -> { go.await(); return cancel(ids, null, 5, null); });
            go.countDown();
            String sr = s.get(10, TimeUnit.SECONDS);
            String cr = c.get(10, TimeUnit.SECONDS);
            String pair = sr + "/" + cr;
            assertThat(pair).as("round " + i).isIn("PICKED_UP/RENTAL_PICKED_UP", "SCAN_REFUSED_VOID/REFUNDED");
            String[] r = row(ids);
            assertThat(r[0].equals("true") && r[1] != null).as("picked up and refunded").isFalse();
        }
        pool.shutdown();
    }
}
