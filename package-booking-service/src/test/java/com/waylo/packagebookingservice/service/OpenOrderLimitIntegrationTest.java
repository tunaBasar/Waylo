package com.waylo.packagebookingservice.service;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Abuse check 01.01.2027 on real PostgreSQL: {@link OpenOrderLimit#LOCK_SQL} + {@link OpenOrderLimit#COUNT_SQL}, run by
 * many order requests of one customer at the same moment (each its own connection and transaction, the order row written
 * before commit as createXxxOrder does). With 4 open orders and a limit of 5, exactly one more order gets through.
 * Expired and cancelled orders do not count, another customer is not blocked.
 */
@Testcontainers
class OpenOrderLimitIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final int MAX = 5;

    @BeforeAll
    static void migrate() {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
    }

    static Connection connect() throws Exception {
        return DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    }

    static void order(Connection c, UUID customer, String status, Instant holdUntil) throws Exception {
        try (PreparedStatement p = c.prepareStatement("INSERT INTO orders (id, customer_id, status, currency, total_amount, hold_expires_at)"
                + " VALUES (?, ?, ?, 'TRY', 100, ?)")) {
            p.setObject(1, UUID.randomUUID());
            p.setObject(2, customer);
            p.setString(3, status);
            p.setTimestamp(4, holdUntil == null ? null : Timestamp.from(holdUntil));
            p.executeUpdate();
        }
    }

    /** One order request: lock, count, write the order when there is room, commit. True = the order was created. */
    static boolean request(UUID customer) throws Exception {
        try (Connection c = connect()) {
            c.setAutoCommit(false);
            try (PreparedStatement lock = c.prepareStatement(OpenOrderLimit.LOCK_SQL.replace(":key", "?"))) {
                lock.setString(1, "open-orders:" + customer);
                lock.executeQuery().close();
            }
            long open;
            try (PreparedStatement count = c.prepareStatement(OpenOrderLimit.COUNT_SQL.replace(":customer", "?").replace(":now", "?"))) {
                count.setObject(1, customer);
                count.setTimestamp(2, Timestamp.from(Instant.now()));
                try (ResultSet r = count.executeQuery()) {
                    r.next();
                    open = r.getLong(1);
                }
            }
            if (open >= MAX) {
                c.rollback();
                return false;
            }
            Thread.sleep(50); // the holds are taken here: other requests must wait on the lock meanwhile
            order(c, customer, "PENDING", Instant.now().plusSeconds(900));
            c.commit();
            return true;
        }
    }

    static long live(UUID customer) throws Exception {
        try (Connection c = connect(); PreparedStatement p = c.prepareStatement(
                OpenOrderLimit.COUNT_SQL.replace(":customer", "?").replace(":now", "?"))) {
            p.setObject(1, customer);
            p.setTimestamp(2, Timestamp.from(Instant.now()));
            try (ResultSet r = p.executeQuery()) {
                r.next();
                return r.getLong(1);
            }
        }
    }

    @Test
    void parallelRequestsAtTheLimitLetExactlyOneMoreOrderThrough() throws Exception {
        UUID customer = UUID.randomUUID();
        try (Connection c = connect()) {
            for (int i = 0; i < 4; i++) order(c, customer, "PENDING", Instant.now().plusSeconds(900));
            order(c, customer, "PENDING", Instant.now().minusSeconds(60)); // hold ran out, the sweep has not run yet
            order(c, customer, "EXPIRED", Instant.now().minusSeconds(600));
            order(c, customer, "CANCELLED", Instant.now().plusSeconds(900));
            order(c, customer, "CONFIRMED", Instant.now().plusSeconds(900));
        }
        int n = 8;
        ExecutorService pool = Executors.newFixedThreadPool(n);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Boolean>> results = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            results.add(pool.submit(() -> { start.await(); return request(customer); }));
        }
        start.countDown();
        int created = 0;
        for (Future<Boolean> f : results) if (f.get()) created++;
        pool.shutdown();
        assertThat(created).isEqualTo(1);
        assertThat(live(customer)).isEqualTo(MAX);
        // another customer is not blocked by this one
        assertThat(request(UUID.randomUUID())).isTrue();
    }

    static void split(Connection c, UUID owner, UUID orderId, String status) throws Exception {
        try (PreparedStatement p = c.prepareStatement("INSERT INTO order_splits (order_id, owner_id, status, deadline_at) VALUES (?, ?, ?, now() + interval '1 day')")) {
            p.setObject(1, orderId);
            p.setObject(2, owner);
            p.setString(3, status);
            p.executeUpdate();
        }
    }

    static UUID pendingOrder(Connection c, UUID customer) throws Exception {
        UUID id = UUID.randomUUID();
        try (PreparedStatement p = c.prepareStatement("INSERT INTO orders (id, customer_id, status, currency, total_amount, hold_expires_at)"
                + " VALUES (?, ?, 'PENDING', 'TRY', 100, ?)")) {
            p.setObject(1, id);
            p.setObject(2, customer);
            p.setTimestamp(3, Timestamp.from(Instant.now().plusSeconds(900)));
            p.executeUpdate();
        }
        return id;
    }

    /** One "turn this order into a split" request: lock, count open splits, open it when there is room. */
    static boolean openSplit(UUID owner, UUID orderId, int max) throws Exception {
        try (Connection c = connect()) {
            c.setAutoCommit(false);
            try (PreparedStatement lock = c.prepareStatement(OpenOrderLimit.LOCK_SQL.replace(":key", "?"))) {
                lock.setString(1, "open-splits:" + owner);
                lock.executeQuery().close();
            }
            long open;
            try (PreparedStatement count = c.prepareStatement(OpenOrderLimit.COUNT_SPLITS_SQL.replace(":owner", "?"))) {
                count.setObject(1, owner);
                try (ResultSet r = count.executeQuery()) { r.next(); open = r.getLong(1); }
            }
            if (open >= max) { c.rollback(); return false; }
            Thread.sleep(50); // the holds are extended here
            split(c, owner, orderId, "OPEN");
            c.commit();
            return true;
        }
    }

    @Test
    void parallelSplitsAtTheLimitLetExactlyOneMoreThrough() throws Exception {
        UUID owner = UUID.randomUUID();
        List<UUID> candidates = new ArrayList<>();
        try (Connection c = connect()) {
            split(c, owner, pendingOrder(c, owner), "OPEN");                 // one open split
            split(c, owner, pendingOrder(c, owner), "CANCELLED");            // does not count
            for (int i = 0; i < 6; i++) candidates.add(pendingOrder(c, owner));
        }
        ExecutorService pool = Executors.newFixedThreadPool(candidates.size());
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Boolean>> results = new ArrayList<>();
        for (UUID o : candidates) results.add(pool.submit(() -> { start.await(); return openSplit(owner, o, 2); }));
        start.countDown();
        int opened = 0;
        for (Future<Boolean> f : results) if (f.get()) opened++;
        pool.shutdown();
        assertThat(opened).isEqualTo(1); // 1 existing + 1 = the limit of 2
        // another owner is not blocked
        UUID other = UUID.randomUUID();
        UUID o;
        try (Connection c = connect()) { o = pendingOrder(c, other); }
        assertThat(openSplit(other, o, 2)).isTrue();
    }
}
