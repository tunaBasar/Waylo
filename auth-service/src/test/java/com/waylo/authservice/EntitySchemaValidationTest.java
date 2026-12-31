package com.waylo.authservice;

import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Runs in the normal test task (Testcontainers), unlike OrganizationPersistenceIntegrationTest which needs AUTH_TEST_DB_URL.
 * Flyway schema plus every entity with ddl-auto=validate on a real PostgreSQL, the way the container starts. Catches a
 * column type the entity does not match (SMALLINT against Integer, CHAR against String) before the service fails to boot.
 */
@Testcontainers
class EntitySchemaValidationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    @Test
    void entitiesMatchTheFlywaySchema() {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        LocalContainerEntityManagerFactoryBean emf = new LocalContainerEntityManagerFactoryBean();
        emf.setDataSource(new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()));
        emf.setPackagesToScan(getClass().getPackageName());
        emf.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
        emf.setJpaPropertyMap(Map.of(
                "hibernate.hbm2ddl.auto", "validate",
                "hibernate.physical_naming_strategy", "org.hibernate.boot.model.naming.CamelCaseToUnderscoresNamingStrategy",
                "hibernate.implicit_naming_strategy", "org.springframework.boot.hibernate.SpringImplicitNamingStrategy"));
        emf.afterPropertiesSet(); // throws SchemaManagementException on a mismatch
        EntityManagerFactory f = emf.getObject();
        assertThat(f).isNotNull();
        assertThat(f.getMetamodel().getEntities()).isNotEmpty();
        f.close();
    }
}
