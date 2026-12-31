package com.waylo.hotelservice.channel;

import com.waylo.hotelservice.channel.ChannelDtos.AvailabilityItem;
import com.waylo.hotelservice.channel.ChannelKeyService.CreatedKey;
import com.waylo.hotelservice.channel.ChannelKeyService.Principal;
import com.waylo.hotelservice.exception.BusinessRuleException;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.repository.HotelRepository;
import com.waylo.hotelservice.service.InventoryServiceImpl;
import com.waylo.hotelservice.service.RateServiceImpl;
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
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * D123 4.4 on a real PostgreSQL with RLS: the key is stored hashed, reaches only its own organization's hotels and
 * only its own permissions, a revoked key stops working, and the channel cannot go below what is sold.
 */
@Testcontainers
class ChannelApiIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID ORG_A = UUID.randomUUID();
    static final UUID ORG_B = UUID.randomUUID();
    static final UUID HOTEL_A = UUID.randomUUID();
    static final UUID HOTEL_B = UUID.randomUUID();
    static final UUID RT_A = UUID.randomUUID();
    static final UUID RT_B = UUID.randomUUID();
    static final UUID USER = UUID.randomUUID();

    static HikariDataSource dataSource;
    static AnnotationConfigApplicationContext ctx;
    static ChannelKeyService keys;
    static ChannelService channel;

    @Configuration
    @EnableTransactionManagement
    @EnableJpaRepositories(basePackages = {"com.waylo.hotelservice.repository", "com.waylo.hotelservice.channel"})
    @Import({ChannelKeyService.class, ChannelService.class, InventoryServiceImpl.class, RateServiceImpl.class})
    static class Config {
        @Bean DataSource dataSource() { return dataSource; }
        @Bean Clock clock() { return Clock.systemUTC(); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds) {
            LocalContainerEntityManagerFactoryBean f = new LocalContainerEntityManagerFactoryBean();
            f.setDataSource(ds);
            f.setPersistenceProvider(new HibernatePersistenceProvider());
            f.setPackagesToScan("com.waylo.hotelservice.domain", "com.waylo.hotelservice.channel");
            f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none"));
            return f;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory emf) {
            JpaTransactionManager m = new JpaTransactionManager(emf);
            m.setJpaDialect(new TenantAwareJpaDialect());
            return m;
        }
    }

    @BeforeAll
    static void setUp() throws Exception {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(POSTGRES.getJdbcUrl());
        dataSource.setUsername(POSTGRES.getUsername());
        dataSource.setPassword(POSTGRES.getPassword());
        LocalDate d = LocalDate.now().plusDays(20);
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            for (UUID[] h : List.of(new UUID[]{HOTEL_A, ORG_A, RT_A}, new UUID[]{HOTEL_B, ORG_B, RT_B})) {
                s.execute("INSERT INTO hotels (id, name, city, country, address, star_rating, organization_id) VALUES ('"
                        + h[0] + "', 'H', 'Antalya', 'TR', 'x', 3, '" + h[1] + "')");
                s.execute("INSERT INTO room_types (id, hotel_id, code, name, max_adults, max_children, max_occupancy) VALUES ('"
                        + h[2] + "', '" + h[0] + "', 'DBL', 'Double', 2, 0, 2)");
                s.execute("INSERT INTO daily_inventory (id, hotel_id, room_type_id, stay_date, allotment, confirmed, own_sold) VALUES (gen_random_uuid(), '"
                        + h[0] + "', '" + h[2] + "', '" + d + "', 5, 2, 1)");
            }
        }
        ctx = new AnnotationConfigApplicationContext(Config.class);
        keys = ctx.getBean(ChannelKeyService.class);
        channel = ctx.getBean(ChannelService.class);
    }

    @AfterAll
    static void tearDown() {
        if (ctx != null) ctx.close();
        if (dataSource != null) dataSource.close();
    }

    @AfterEach
    void clear() {
        TenantContext.clear();
    }

    private static CreatedKey newKey(UUID org, ChannelPermission... perms) {
        TenantContext.set(TenantContext.Mode.PUBLIC);
        TenantContext.authorizePartner(org);
        CreatedKey k = keys.create(org, USER, "Test", perms.length == 0 ? EnumSet.allOf(ChannelPermission.class) : EnumSet.of(perms[0], perms));
        TenantContext.clear();
        return k;
    }

    @Test
    void keyIsStoredHashedOnly() throws Exception {
        CreatedKey k = newKey(ORG_A);
        assertThat(k.secret()).matches(ChannelKeyService.FORMAT.pattern());
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement();
             ResultSet rs = s.executeQuery("SELECT * FROM channel_api_keys WHERE id = '" + k.key().getId() + "'")) {
            rs.next();
            for (int i = 1; i <= rs.getMetaData().getColumnCount(); i++) {
                String v = rs.getString(i);
                assertThat(v == null ? "" : v).doesNotContain(k.secret().substring(k.secret().lastIndexOf('_') + 1));
            }
            assertThat(rs.getString("key_hash")).isEqualTo(ChannelKeyService.sha256(k.secret()));
        }
        assertThat(k.key().toString()).doesNotContain(k.key().getKeyHash());
    }

    @Test
    void keyReachesOnlyItsOwnOrganization() {
        CreatedKey k = newKey(ORG_A);
        TenantContext.set(TenantContext.Mode.ADMIN); // even a forged ADMIN context is dropped by authenticate
        Principal p = keys.authenticate(k.secret());
        assertThat(p.organizationId()).isEqualTo(ORG_A);
        assertThat(TenantContext.current().mode()).isEqualTo(TenantContext.Mode.PARTNER);
        assertThat(TenantContext.current().orgIds()).containsExactly(ORG_A);

        assertThat(channel.hotels(p)).extracting(ChannelDtos.HotelView::id).containsExactly(HOTEL_A);
        LocalDate d = LocalDate.now().plusDays(20);
        assertThat(channel.availability(p, HOTEL_A, d, d)).singleElement()
                .satisfies(v -> { assertThat(v.sold()).isEqualTo(3); assertThat(v.available()).isEqualTo(2); });
        assertThatThrownBy(() -> channel.availability(p, HOTEL_B, d, d)).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> channel.updateAvailability(p, HOTEL_B, List.of(new AvailabilityItem(RT_B, d, 9, null, null))))
                .isInstanceOf(ResourceNotFoundException.class);
        // the database itself hides the other organization's hotel in this context (RLS)
        assertThat(ctx.getBean(HotelRepository.class).findById(HOTEL_B)).isEmpty();
        assertThat(channel.reservations(p, Instant.EPOCH, null).items()).isEmpty();
    }

    @Test
    void keyHasOnlyItsOwnPermissionsAndRevokeStopsIt() {
        CreatedKey k = newKey(ORG_A, ChannelPermission.AVAILABILITY_READ);
        Principal p = keys.authenticate(k.secret());
        ChannelService.require(p, ChannelPermission.AVAILABILITY_READ);
        for (ChannelPermission other : EnumSet.complementOf(EnumSet.of(ChannelPermission.AVAILABILITY_READ))) {
            assertThatThrownBy(() -> ChannelService.require(p, other))
                    .isInstanceOfSatisfying(ChannelAuthException.class, e -> {
                        assertThat(e.isForbidden()).isTrue();
                        assertThat(e.getCode()).isEqualTo("PERMISSION_DENIED");
                    });
        }
        TenantContext.set(TenantContext.Mode.PUBLIC);
        TenantContext.authorizePartner(ORG_A);
        keys.revoke(ORG_A, USER, k.key().getId());
        assertThatThrownBy(() -> keys.authenticate(k.secret()))
                .isInstanceOfSatisfying(ChannelAuthException.class, e -> assertThat(e.getCode()).isEqualTo("API_KEY_REVOKED"));
        // a wrong secret with a real prefix is just invalid, and says nothing about the key
        String forged = k.secret().substring(0, k.secret().lastIndexOf('_') + 1) + "B".repeat(43);
        assertThatThrownBy(() -> keys.authenticate(forged))
                .isInstanceOfSatisfying(ChannelAuthException.class, e -> {
                    assertThat(e.getCode()).isEqualTo("API_KEY_INVALID");
                    assertThat(e.getMessage()).doesNotContain("wlc_");
                });
    }

    @Test
    void channelCannotLowerBelowWhatIsSold() {
        CreatedKey k = newKey(ORG_A);
        Principal p = keys.authenticate(k.secret());
        LocalDate d = LocalDate.now().plusDays(20);
        // confirmed 2 + own sold 1 = 3: allotment 2 is refused, 3 is fine
        assertThatThrownBy(() -> channel.updateAvailability(p, HOTEL_A, List.of(new AvailabilityItem(RT_A, d, 2, null, null))))
                .isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> channel.updateAvailability(p, HOTEL_A, List.of(new AvailabilityItem(RT_A, d, null, 3, null))))
                .isInstanceOf(BusinessRuleException.class);
        assertThat(channel.updateAvailability(p, HOTEL_A, List.of(new AvailabilityItem(RT_A, d, 3, null, null))))
                .singleElement().satisfies(v -> assertThat(v.available()).isZero());
    }
}
