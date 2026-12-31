package com.waylo.hotelservice.amenity;

import com.waylo.hotelservice.tenant.TenantAwareJpaDialect;
import com.waylo.hotelservice.tenant.TenantContext;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.hibernate.jpa.HibernatePersistenceProvider;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Connection;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** V24 on top of V1..V23: catalogue, "has all of" filter on the GIN indexed arrays, RLS on writes, the entered flag. */
@Testcontainers
class AmenityMigrationIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID ORG_A = UUID.randomUUID();
    static final UUID ORG_B = UUID.randomUUID();
    static final UUID HOTEL_A = UUID.randomUUID();
    static final UUID HOTEL_B = UUID.randomUUID();
    static final UUID RT_A1 = UUID.randomUUID();
    static final UUID RT_A2 = UUID.randomUUID();
    static final UUID RT_B1 = UUID.randomUUID();

    static HikariDataSource dataSource;
    static EntityManagerFactory emf;
    static TransactionTemplate tx;
    static AmenityRepository repository;
    static AmenityService service;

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
            hotel(s, HOTEL_A, ORG_A, "{free_wifi,outdoor_pool}");
            hotel(s, HOTEL_B, ORG_B, "{free_wifi}");
            roomType(s, RT_A1, HOTEL_A, "A1", "ACTIVE", "{sea_view,balcony}");
            roomType(s, RT_A2, HOTEL_A, "A2", "ACTIVE", "{sea_view}");
            roomType(s, RT_B1, HOTEL_B, "B1", "INACTIVE", "{sea_view,balcony}");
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
        EntityManager shared = SharedEntityManagerCreator.createSharedEntityManager(emf);
        repository = new AmenityRepository(shared);
        service = new AmenityService(repository);
    }

    private static void hotel(Statement s, UUID id, UUID org, String codes) throws Exception {
        s.execute("INSERT INTO hotels (id, name, city, country, address, star_rating, active, organization_id, "
                + "publication_status, published_at, amenity_codes) VALUES ('" + id + "','H','Antalya','TR','x',3,true,'"
                + org + "','PUBLISHED', now(), '" + codes + "')");
    }

    private static void roomType(Statement s, UUID id, UUID hotel, String code, String status, String codes) throws Exception {
        s.execute("INSERT INTO room_types (id, hotel_id, code, name, max_adults, max_children, max_occupancy, status, "
                + "amenity_codes) VALUES ('" + id + "','" + hotel + "','" + code + "','Oda " + code + "',2,1,3,'"
                + status + "','" + codes + "')");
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

    private static <T> T inTx(Supplier<T> work) {
        return tx.execute(st -> work.get());
    }

    @Test
    void catalogueHasTheContractGroupsAndAccessibilityItems() {
        TenantContext.set(TenantContext.Mode.PUBLIC);
        List<AmenityDtos.CatalogueItem> items = inTx(service::catalogue);
        assertThat(items).extracting(AmenityDtos.CatalogueItem::group).containsOnly(
                "GENERAL", "POOL_WELLNESS", "FAMILY", "ROOM", "FOOD", "BUSINESS", "ACCESSIBILITY");
        assertThat(items).extracting(AmenityDtos.CatalogueItem::nameTr).contains("Kaplıca (termal)",
                "Basamaksız giriş", "Rampa", "Asansör", "Engelli odası", "Tutunma barlı banyo", "Engelli otoparkı",
                "Kabartma yazı", "İşitme döngüsü", "Rehber köpek kabul edilir", "Işıklı uyarı");
    }

    @Test
    void hotelFilterNeedsEveryCode() {
        TenantContext.set(TenantContext.Mode.PUBLIC);
        assertThat(inTx(() -> repository.hotelsWithAll(List.of("free_wifi", "outdoor_pool")))).containsExactly(HOTEL_A);
        assertThat(inTx(() -> repository.hotelsWithAll(List.of("free_wifi")))).containsExactlyInAnyOrder(HOTEL_A, HOTEL_B);
    }

    @Test
    void roomFilterNeedsEveryCodeOnOneActiveRoomType() {
        TenantContext.set(TenantContext.Mode.PUBLIC);
        assertThat(inTx(() -> repository.activeRoomTypesWithAll(List.of("sea_view", "balcony"))))
                .isEqualTo(Map.of(HOTEL_A, Set.of(RT_A1)));
        assertThat(inTx(() -> repository.activeRoomTypesWithAll(List.of("sea_view"))))
                .isEqualTo(Map.of(HOTEL_A, Set.of(RT_A1, RT_A2)));
    }

    @Test
    void matchCombinesHotelAndRoomLevel_andRejectsUnknownCodes() {
        TenantContext.set(TenantContext.Mode.PUBLIC);
        AmenityMatch m = inTx(() -> service.match(List.of("free_wifi,balcony")));
        assertThat(m.hotelIds()).containsExactly(HOTEL_A);
        assertThat(m.allowsRoomType(HOTEL_A, RT_A1)).isTrue();
        assertThat(m.allowsRoomType(HOTEL_A, RT_A2)).isFalse();
        assertThat(inTx(() -> service.match(List.of("free_wifi", "outdoor_pool", "balcony"))).hotelIds())
                .containsExactly(HOTEL_A);
        assertThat(inTx(() -> service.match(List.of(" ", "")))).isNull();
        assertThatThrownBy(() -> inTx(() -> service.match(List.of("free_wifi", "jacuzzi_on_mars"))))
                .isInstanceOf(AmenityValidationException.class).hasMessageContaining("jacuzzi_on_mars");
    }

    @Test
    void ginIndexesExist() {
        TenantContext.set(TenantContext.Mode.ADMIN);
        List<?> rows = inTx(() -> SharedEntityManagerCreator.createSharedEntityManager(emf).createNativeQuery(
                "SELECT indexname FROM pg_indexes WHERE indexdef LIKE '%USING gin (amenity_codes)%'").getResultList());
        assertThat(rows).extracting(Object::toString)
                .contains("idx_hotels_amenity_codes", "idx_room_types_amenity_codes");
    }

    @Test
    void partnerWritesOnlyOwnHotel_andAccessibilityIsEnteredOnlyByTheHotel() {
        TenantContext.set(TenantContext.Mode.PUBLIC);
        assertThat(inTx(() -> service.get(HOTEL_B, false)).accessibilityEntered()).isFalse();

        TenantContext.set(TenantContext.Mode.PUBLIC);
        TenantContext.authorizePartner(ORG_A);
        inTx(() -> { repository.saveHotel(HOTEL_B, List.of("spa"), 3, 90, 0); return null; });
        TenantContext.set(TenantContext.Mode.PUBLIC);
        assertThat(inTx(() -> service.get(HOTEL_B, false)).hotelCodes()).containsExactly("free_wifi");

        TenantContext.set(TenantContext.Mode.PUBLIC);
        TenantContext.authorizePartner(ORG_B);
        AmenityDtos.HotelAmenities saved = inTx(() -> service.update(HOTEL_B, new AmenityDtos.UpdateRequest(
                List.of("free_wifi", "elevator"), List.of(new AmenityDtos.RoomTypeCodes(RT_B1, List.of("bathtub"))),
                null, null, 0)));
        assertThat(saved.hotelCodes()).containsExactly("free_wifi", "elevator");
        assertThat(saved.access().entranceSteps()).isZero();
        assertThat(saved.accessibilityEntered()).isTrue();
        assertThat(saved.roomTypes()).singleElement().satisfies(r -> assertThat(r.codes()).containsExactly("bathtub"));

        TenantContext.set(TenantContext.Mode.PUBLIC);
        TenantContext.authorizePartner(ORG_B);
        assertThatThrownBy(() -> inTx(() -> service.update(HOTEL_B, new AmenityDtos.UpdateRequest(
                List.of("balcony"), null, null, null, null)))).isInstanceOf(AmenityValidationException.class);
        TenantContext.set(TenantContext.Mode.PUBLIC);
        TenantContext.authorizePartner(ORG_B);
        assertThatThrownBy(() -> inTx(() -> service.update(HOTEL_B, new AmenityDtos.UpdateRequest(
                List.of(), List.of(new AmenityDtos.RoomTypeCodes(RT_A1, List.of())), null, null, null))))
                .isInstanceOf(AmenityValidationException.class);
        TenantContext.set(TenantContext.Mode.PUBLIC);
        TenantContext.authorizePartner(ORG_B);
        assertThatThrownBy(() -> inTx(() -> service.update(HOTEL_B, new AmenityDtos.UpdateRequest(
                List.of(), null, null, 10, null)))).isInstanceOf(AmenityValidationException.class);
    }
}
