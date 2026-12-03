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
import org.springframework.orm.jpa.EntityManagerFactoryUtils;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Connection;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** V16 on top of V1..V15 (same Testcontainers pattern as the V11 test): hotel_documents shape and RLS isolation. */
@Testcontainers
class HotelDocumentsRlsIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID ORG_A = UUID.randomUUID();
    static final UUID ORG_B = UUID.randomUUID();
    static final UUID ORG_C = UUID.randomUUID();
    static final UUID HOTEL_A = UUID.randomUUID();
    static final UUID HOTEL_B = UUID.randomUUID();
    static final UUID USER = UUID.randomUUID();
    static final UUID TAX_A = UUID.randomUUID();
    static final UUID TOURISM_A_PENDING = UUID.randomUUID();
    static final UUID TOURISM_A_APPROVED = UUID.randomUUID();
    static final UUID TAX_B = UUID.randomUUID();
    static final UUID TOURISM_B_APPROVED = UUID.randomUUID();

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
            hotel(s, HOTEL_A, ORG_A);
            hotel(s, HOTEL_B, ORG_B);
            doc(s, TAX_A, ORG_A, null, "TAX_CERTIFICATE", "APPROVED");
            doc(s, TOURISM_A_PENDING, ORG_A, HOTEL_A, "TOURISM_CERTIFICATE", "PENDING");
            doc(s, TOURISM_A_APPROVED, ORG_A, HOTEL_A, "TOURISM_CERTIFICATE", "APPROVED");
            doc(s, TAX_B, ORG_B, null, "TAX_CERTIFICATE", "PENDING");
            doc(s, TOURISM_B_APPROVED, ORG_B, HOTEL_B, "TOURISM_CERTIFICATE", "APPROVED");
        }

        LocalContainerEntityManagerFactoryBean factory = new LocalContainerEntityManagerFactoryBean();
        factory.setDataSource(dataSource);
        factory.setPersistenceProvider(new HibernatePersistenceProvider());
        factory.setPackagesToScan("com.waylo.hotelservice.domain");
        factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none"));
        factory.afterPropertiesSet();
        emf = factory.getObject();
        JpaTransactionManager manager = new JpaTransactionManager(emf);
        manager.setJpaDialect(new TenantAwareJpaDialect());
        tx = new TransactionTemplate(manager);
    }

    private static void hotel(Statement s, UUID id, UUID org) throws Exception {
        s.execute("INSERT INTO hotels (id, name, city, country, address, star_rating, active, organization_id, publication_status, published_at) VALUES ('"
                + id + "','H','Antalya','TR','x',3,true,'" + org + "','PUBLISHED', now())");
    }

    private static void doc(Statement s, UUID id, UUID org, UUID hotel, String type, String status) throws Exception {
        s.execute("INSERT INTO hotel_documents (id, organization_id, hotel_id, type, document_number, status, file_name, content_type, size_bytes, storage_key, uploaded_by) VALUES ('"
                + id + "','" + org + "'," + (hotel == null ? "NULL" : "'" + hotel + "'") + ",'" + type + "','N-1','" + status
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

    private void partner(UUID org) {
        TenantContext.set(TenantContext.Mode.PUBLIC);
        TenantContext.authorizePartner(org);
    }

    @SuppressWarnings("unchecked")
    private List<UUID> ids() {
        return tx.execute(st -> (List<UUID>) EntityManagerFactoryUtils.getTransactionalEntityManager(emf)
                .createNativeQuery("SELECT id FROM hotel_documents").getResultList());
    }

    private int exec(String sql) {
        return tx.execute(st -> EntityManagerFactoryUtils.getTransactionalEntityManager(emf).createNativeQuery(sql).executeUpdate());
    }

    private String insert(UUID org, UUID hotel, String type, String status) {
        return "INSERT INTO hotel_documents (id, organization_id, hotel_id, type, document_number, status, file_name, content_type, size_bytes, storage_key, uploaded_by) VALUES ('"
                + UUID.randomUUID() + "','" + org + "'," + (hotel == null ? "NULL" : "'" + hotel + "'") + ",'" + type + "','N-2','" + status
                + "','f.pdf','application/pdf',10,'" + UUID.randomUUID() + "','" + USER + "')";
    }

    @Test
    void partnerListsAndReadsOnlyOwnOrganizationDocuments() {
        partner(ORG_A);
        assertThat(ids()).containsExactlyInAnyOrder(TAX_A, TOURISM_A_PENDING, TOURISM_A_APPROVED);
        partner(ORG_B);
        assertThat(ids()).containsExactlyInAnyOrder(TAX_B, TOURISM_B_APPROVED);
    }

    @Test
    void publicSeesOnlyApprovedTourismCertificates() {
        TenantContext.set(TenantContext.Mode.PUBLIC);
        assertThat(ids()).containsExactlyInAnyOrder(TOURISM_A_APPROVED, TOURISM_B_APPROVED);
    }

    @Test
    void adminAndServiceSeeEverything() {
        TenantContext.set(TenantContext.Mode.ADMIN);
        assertThat(ids()).hasSizeGreaterThanOrEqualTo(5).contains(TAX_A, TAX_B);
        TenantContext.set(TenantContext.Mode.SERVICE);
        assertThat(ids()).hasSizeGreaterThanOrEqualTo(5).contains(TAX_A, TAX_B);
    }

    @Test
    void partnerInsertsOnlyPendingRowsForOwnOrganization() {
        partner(ORG_C);
        assertThat(exec(insert(ORG_C, HOTEL_A, "TOURISM_CERTIFICATE", "PENDING"))).isEqualTo(1);
        partner(ORG_A);
        assertThatThrownBy(() -> exec(insert(ORG_B, HOTEL_B, "TOURISM_CERTIFICATE", "PENDING")))
                .hasMessageContaining("row-level security");
        partner(ORG_A);
        assertThatThrownBy(() -> exec(insert(ORG_A, HOTEL_A, "TOURISM_CERTIFICATE", "APPROVED")))
                .hasMessageContaining("row-level security");
        TenantContext.set(TenantContext.Mode.PUBLIC);
        assertThatThrownBy(() -> exec(insert(ORG_A, HOTEL_A, "TOURISM_CERTIFICATE", "PENDING")))
                .hasMessageContaining("row-level security");
    }

    @Test
    void partnerCannotReviewItsOwnDocument_orTouchAnotherOrganization() {
        partner(ORG_A);
        assertThat(exec("UPDATE hotel_documents SET status = 'APPROVED' WHERE id = '" + TOURISM_A_PENDING + "'")).isZero();
        partner(ORG_B);
        assertThat(exec("UPDATE hotel_documents SET status = 'REJECTED' WHERE id = '" + TOURISM_A_PENDING + "'")).isZero();
        TenantContext.set(TenantContext.Mode.PUBLIC);
        assertThat(exec("UPDATE hotel_documents SET status = 'APPROVED'")).isZero();
        TenantContext.set(TenantContext.Mode.ADMIN);
        assertThat(exec("UPDATE hotel_documents SET reviewed_by = '" + USER + "' WHERE id = '" + TOURISM_A_PENDING + "'")).isEqualTo(1);
    }

    @Test
    void shapeConstraints_levelStatusAndNoCascade() {
        TenantContext.set(TenantContext.Mode.ADMIN);
        assertThatThrownBy(() -> exec(insert(ORG_A, HOTEL_A, "TAX_CERTIFICATE", "PENDING")))
                .hasMessageContaining("chk_hotel_documents_level");
        TenantContext.set(TenantContext.Mode.ADMIN);
        assertThatThrownBy(() -> exec(insert(ORG_A, null, "TOURISM_CERTIFICATE", "PENDING")))
                .hasMessageContaining("chk_hotel_documents_level");
        TenantContext.set(TenantContext.Mode.ADMIN);
        assertThatThrownBy(() -> exec(insert(ORG_A, null, "OTHER", "PENDING"))).isInstanceOf(RuntimeException.class);
        TenantContext.set(TenantContext.Mode.ADMIN);
        assertThatThrownBy(() -> exec("DELETE FROM hotels WHERE id = '" + HOTEL_B + "'")).isInstanceOf(RuntimeException.class);
    }
}
