package com.waylo.hotelservice.documents;

import com.waylo.hotelservice.tenant.TenantAwareJpaDialect;
import com.waylo.hotelservice.tenant.TenantContext;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.hibernate.jpa.HibernatePersistenceProvider;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.data.jpa.repository.support.JpaRepositoryFactory;
import org.springframework.orm.jpa.EntityManagerFactoryUtils;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Connection;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Contract 1.8 on a real PostgreSQL: a tourism certificate that ended yesterday (Europe/Istanbul) puts the
 * hotel into the expired set, read the way the public projection reads it (PUBLIC mode, RLS on).
 */
@Testcontainers
class ExpiredCertificateHotelIdsIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    // 2026-12-07T22:30Z is 2026-12-08 01:30 in Istanbul, so "yesterday" there is 2026-12-07 (still today in UTC).
    static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-07T22:30:00Z"), ZoneOffset.UTC);

    static final UUID ORG = UUID.randomUUID();
    static final UUID USER = UUID.randomUUID();
    static final UUID ENDED_YESTERDAY = UUID.randomUUID();
    static final UUID ENDS_TODAY = UUID.randomUUID();
    static final UUID ONE_EXPIRED_ONE_OPEN_ENDED = UUID.randomUUID();
    static final UUID EXPIRED_PLUS_PENDING_VALID = UUID.randomUUID();
    static final UUID ONLY_REJECTED_EXPIRED = UUID.randomUUID();
    static final UUID NO_CERTIFICATE = UUID.randomUUID();

    static HikariDataSource dataSource;
    static EntityManagerFactory emf;
    static TransactionTemplate tx;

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
            for (UUID hotel : new UUID[] {ENDED_YESTERDAY, ENDS_TODAY, ONE_EXPIRED_ONE_OPEN_ENDED,
                    EXPIRED_PLUS_PENDING_VALID, ONLY_REJECTED_EXPIRED, NO_CERTIFICATE}) {
                s.execute("INSERT INTO hotels (id, name, city, country, address, star_rating, active, organization_id, publication_status, published_at) VALUES ('"
                        + hotel + "','H','Antalya','TR','x',3,true,'" + ORG + "','PUBLISHED', now())");
            }
            doc(s, ENDED_YESTERDAY, "APPROVED", "'2026-12-07'");
            doc(s, ENDS_TODAY, "APPROVED", "'2026-12-08'");
            doc(s, ONE_EXPIRED_ONE_OPEN_ENDED, "APPROVED", "'2026-12-07'");
            doc(s, ONE_EXPIRED_ONE_OPEN_ENDED, "APPROVED", "NULL");
            doc(s, EXPIRED_PLUS_PENDING_VALID, "APPROVED", "'2026-12-07'");
            doc(s, EXPIRED_PLUS_PENDING_VALID, "PENDING", "'2027-12-07'");
            doc(s, ONLY_REJECTED_EXPIRED, "REJECTED", "'2026-12-07'");
        }

        LocalContainerEntityManagerFactoryBean factory = new LocalContainerEntityManagerFactoryBean();
        factory.setDataSource(dataSource);
        factory.setPersistenceProvider(new HibernatePersistenceProvider());
        factory.setPackagesToScan("com.waylo.hotelservice.domain", "com.waylo.hotelservice.documents");
        factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none"));
        factory.afterPropertiesSet();
        emf = factory.getObject();
        JpaTransactionManager manager = new JpaTransactionManager(emf);
        manager.setJpaDialect(new TenantAwareJpaDialect());
        tx = new TransactionTemplate(manager);
    }

    private static void doc(Statement s, UUID hotel, String status, String validUntil) throws Exception {
        s.execute("INSERT INTO hotel_documents (id, organization_id, hotel_id, type, document_number, valid_until, status, file_name, content_type, size_bytes, storage_key, uploaded_by) VALUES ('"
                + UUID.randomUUID() + "','" + ORG + "','" + hotel + "','TOURISM_CERTIFICATE','N-1'," + validUntil + ",'" + status
                + "','f.pdf','application/pdf',10,'" + UUID.randomUUID() + "','" + USER + "')");
    }

    @AfterAll
    static void tearDown() {
        if (emf != null) emf.close();
        if (dataSource != null) dataSource.close();
    }

    @AfterEach
    void clear() {
        TenantContext.clear();
    }

    @Test
    void certificateThatEndedYesterdayOnIstanbulDateDelistsOnlyThatHotel() {
        // Refresh runs on a scheduler thread (SERVICE mode) in production; here the thread is set to SERVICE.
        TenantContext.set(TenantContext.Mode.SERVICE);

        Set<UUID> expired = tx.execute(st -> {
            HotelDocumentRepository repository = new JpaRepositoryFactory(
                    EntityManagerFactoryUtils.getTransactionalEntityManager(emf)).getRepository(HotelDocumentRepository.class);
            ExpiredCertificateHotelIdsCache cache = new ExpiredCertificateHotelIdsCache(repository, CLOCK);
            cache.refresh();
            return cache.get();
        });

        assertThat(expired).containsExactlyInAnyOrder(ENDED_YESTERDAY, EXPIRED_PLUS_PENDING_VALID);
    }
}
