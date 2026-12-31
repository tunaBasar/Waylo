package com.waylo.notificationservice.repository;

import com.waylo.notificationservice.domain.Notification;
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
import java.sql.PreparedStatement;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** The bell order on a real PostgreSQL: newest first, then id; the old query returned the rows in heap order. */
@Testcontainers
class NotificationRepositoryOrderIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID CUSTOMER = UUID.randomUUID();
    static final Instant T0 = Instant.parse("2026-12-31T07:00:00Z");
    // inserted in the order the live answer showed (07:01, 07:01, 06:59, 07:05, 07:55)
    static final UUID A = UUID.fromString("00000000-0000-0000-0000-00000000000a");
    static final UUID B = UUID.fromString("00000000-0000-0000-0000-00000000000b");
    static final UUID C = UUID.fromString("00000000-0000-0000-0000-00000000000c");
    static final UUID D = UUID.fromString("00000000-0000-0000-0000-00000000000d");
    static final UUID E = UUID.fromString("00000000-0000-0000-0000-00000000000e");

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
        try (Connection c = dataSource.getConnection()) {
            insert(c, A, CUSTOMER, T0.plusSeconds(60));
            insert(c, B, CUSTOMER, T0.plusSeconds(60)); // same time as A: id decides
            insert(c, C, CUSTOMER, T0.minusSeconds(60));
            insert(c, D, CUSTOMER, T0.plusSeconds(300));
            insert(c, E, CUSTOMER, T0.plusSeconds(3300));
            insert(c, UUID.randomUUID(), UUID.randomUUID(), T0.plusSeconds(9000)); // another customer
        }
        LocalContainerEntityManagerFactoryBean factory = new LocalContainerEntityManagerFactoryBean();
        factory.setDataSource(dataSource);
        factory.setPersistenceProvider(new HibernatePersistenceProvider());
        factory.setPackagesToScan("com.waylo.notificationservice.domain");
        factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none"));
        factory.afterPropertiesSet();
        emf = factory.getObject();
    }

    private static void insert(Connection c, UUID id, UUID customer, Instant createdAt) throws Exception {
        try (PreparedStatement s = c.prepareStatement("INSERT INTO notifications (id, customer_id, type, recipient, subject, body, "
                + "status, created_at, updated_at) VALUES (?, ?, 'PUSH', 'r', 's', 'b', 'SENT', ?, ?)")) {
            s.setObject(1, id);
            s.setObject(2, customer);
            s.setTimestamp(3, Timestamp.from(createdAt));
            s.setTimestamp(4, Timestamp.from(createdAt));
            s.executeUpdate();
        }
    }

    @AfterAll
    static void tearDown() {
        if (emf != null) emf.close();
        if (dataSource != null) dataSource.close();
    }

    @Test
    void customersRows_newestFirst_thenIdDescending() {
        EntityManager em = emf.createEntityManager();
        try {
            NotificationRepository repository = new JpaRepositoryFactory(em).getRepository(NotificationRepository.class);
            List<UUID> ids = repository.findByCustomerIdOrderByCreatedAtDescIdDesc(CUSTOMER).stream().map(Notification::getId).toList();
            assertThat(ids).containsExactly(E, D, B, A, C);
        } finally {
            em.close();
        }
    }
}
