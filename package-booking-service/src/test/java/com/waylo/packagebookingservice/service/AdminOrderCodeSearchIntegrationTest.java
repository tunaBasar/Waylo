package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.Order;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Root;
import org.flywaydb.core.Flyway;
import org.hibernate.jpa.HibernatePersistenceProvider;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Connection;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** PERSONA-FIXES-CONTRACT.md 12.12: the 8 character code search on a real PostgreSQL (was 500 "uuid ~~ text"). */
@Testcontainers
class AdminOrderCodeSearchIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID FIRST = UUID.fromString("75b878fe-0000-0000-0000-000000000000");
    static final UUID MIDDLE = UUID.fromString("75b878fe-9f83-4a0b-b400-1d38bdaeb1d6");
    static final UUID LAST = UUID.fromString("75b878fe-ffff-ffff-ffff-ffffffffffff");
    static final UUID BEFORE = UUID.fromString("75b878fd-ffff-ffff-ffff-ffffffffffff");
    static final UUID AFTER = UUID.fromString("75b878ff-0000-0000-0000-000000000000");
    static final UUID HIGH = UUID.fromString("f5b878fe-9f83-4a0b-b400-1d38bdaeb1d6"); // signed compare would misplace it

    static HikariDataSource dataSource;
    static EntityManagerFactory emf;

    @BeforeAll
    static void setUp() throws Exception {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(POSTGRES.getJdbcUrl());
        dataSource.setUsername(POSTGRES.getUsername());
        dataSource.setPassword(POSTGRES.getPassword());
        dataSource.setMaximumPoolSize(1);
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            for (UUID id : List.of(FIRST, MIDDLE, LAST, BEFORE, AFTER, HIGH)) {
                s.execute("INSERT INTO orders (id, customer_id, currency, total_amount) VALUES ('" + id + "', '"
                        + UUID.randomUUID() + "', 'TRY', 100)");
            }
        }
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

    List<UUID> search(String code) {
        EntityManager em = emf.createEntityManager();
        try {
            CriteriaBuilder cb = em.getCriteriaBuilder();
            CriteriaQuery<Order> q = cb.createQuery(Order.class);
            Root<Order> root = q.from(Order.class);
            q.select(root).where(AdminOrderService.codeRange(root, cb, AdminOrderService.parseCode(code)));
            return em.createQuery(q).getResultList().stream().map(Order::getId).toList();
        } finally {
            em.close();
        }
    }

    @Test
    void code_findsEveryOrderWithThatPrefix_andNoNeighbour() {
        assertThat(search("75B878FE")).containsExactlyInAnyOrder(FIRST, MIDDLE, LAST);
        assertThat(search("#75b878fd")).containsExactly(BEFORE);
        assertThat(search("f5b878fe")).containsExactly(HIGH);
        assertThat(search("00000000")).isEmpty();
    }
}
