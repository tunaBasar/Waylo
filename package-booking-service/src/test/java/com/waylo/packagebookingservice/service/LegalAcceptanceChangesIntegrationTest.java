package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderLegalAcceptance;
import com.waylo.packagebookingservice.repository.OrderLegalAcceptanceRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.hibernate.jpa.HibernatePersistenceProvider;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.data.jpa.repository.support.JpaRepositoryFactory;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** i3 on real PostgreSQL (V44): the untick and tick-again rows, read by the native queries, for the whole order and a share. */
@Testcontainers
class LegalAcceptanceChangesIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static EntityManagerFactory emf;

    @BeforeAll
    static void migrate() {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        LocalContainerEntityManagerFactoryBean f = new LocalContainerEntityManagerFactoryBean();
        f.setDataSource(new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()));
        f.setPersistenceProvider(new HibernatePersistenceProvider());
        f.setPackagesToScan("com.waylo.packagebookingservice.domain");
        f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none",
                "hibernate.physical_naming_strategy", "org.hibernate.boot.model.naming.CamelCaseToUnderscoresNamingStrategy"));
        f.afterPropertiesSet();
        emf = f.getObject();
    }

    @AfterAll
    static void close() {
        if (emf != null) emf.close();
    }

    static UUID order(UUID customer) throws Exception {
        UUID id = UUID.randomUUID();
        try (Connection c = DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
             PreparedStatement p = c.prepareStatement("INSERT INTO orders (id, customer_id, status, currency, total_amount) VALUES (?, ?, 'PENDING', 'TRY', 100)")) {
            p.setObject(1, id);
            p.setObject(2, customer);
            p.executeUpdate();
        }
        return id;
    }

    @Test
    void untickThenTickAgainForTheOrderAndForAShare() throws Exception {
        UUID user = UUID.randomUUID();
        UUID orderId = order(user);
        UUID share = UUID.randomUUID();
        EntityManager em = emf.createEntityManager();
        try {
            OrderLegalAcceptanceRepository repo = new JpaRepositoryFactory(em).getRepository(OrderLegalAcceptanceRepository.class);
            assertThat(repo.latestChange(orderId, user, null)).isEmpty();
            em.getTransaction().begin();
            OrderLegalAcceptance a = new OrderLegalAcceptance();
            a.setOrderId(orderId);
            a.setUserId(user);
            a.setDocumentVersion("taslak|OBF+MSS");
            a.setChannel("WEB");
            a.setAcceptedAt(Instant.parse("2027-01-01T10:00:00Z"));
            repo.saveAndFlush(a);
            repo.recordChange(UUID.randomUUID(), orderId, null, user, false, "WEB", Instant.parse("2027-01-01T10:00:05Z"));
            repo.recordChange(UUID.randomUUID(), orderId, share, user, false, "APP", Instant.parse("2027-01-01T10:00:06Z"));
            em.getTransaction().commit();
            assertThat(repo.latestChange(orderId, user, null)).containsExactly(false);
            em.getTransaction().begin();
            repo.recordChange(UUID.randomUUID(), orderId, null, user, true, "WEB", Instant.parse("2027-01-01T10:00:09Z"));
            em.getTransaction().commit();
            assertThat(repo.latestChange(orderId, user, null)).containsExactly(true);
            assertThat(repo.latestChange(orderId, user, share)).containsExactly(false);
            assertThat(repo.latestChange(orderId, UUID.randomUUID(), null)).isEmpty();
            assertThat(repo.findByOrderIdAndUserIdOrderByAcceptedAtAsc(orderId, user)).hasSize(1); // the evidence row stays
        } finally {
            em.close();
        }
    }
}
