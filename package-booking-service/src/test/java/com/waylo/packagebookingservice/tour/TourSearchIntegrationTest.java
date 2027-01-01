package com.waylo.packagebookingservice.tour;

import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.hibernate.jpa.HibernatePersistenceProvider;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

/**
 * Decision D127 on a real PostgreSQL: the public tour list with its filters, the batch queries (sellable departures, sold
 * places, agency documents), the count that fits the cards (a tour of an agency without a valid TÜRSAB certificate is not
 * counted) and the places for the suggestions.
 */
@Testcontainers
class TourSearchIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static HikariDataSource dataSource;
    static AnnotationConfigApplicationContext ctx;
    static JdbcTemplate jdbc;
    static TourService service;
    static final LocalDate TODAY = LocalDate.now(ZoneId.of("Europe/Istanbul"));
    static UUID kapadokya3, kapadokya2, likya, karadeniz, rejected;

    @Configuration
    @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses = TourRepository.class)
    static class Config {
        @Bean DataSource dataSource() { return dataSource; }

        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds) {
            LocalContainerEntityManagerFactoryBean f = new LocalContainerEntityManagerFactoryBean();
            f.setDataSource(ds);
            f.setPersistenceProvider(new HibernatePersistenceProvider());
            f.setPackagesToScan("com.waylo.packagebookingservice.tour");
            f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none",
                    "hibernate.physical_naming_strategy", "org.hibernate.boot.model.naming.CamelCaseToUnderscoresNamingStrategy"));
            return f;
        }

        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory emf) { return new JpaTransactionManager(emf); }

        @Bean TourService tourService(TourRepository t, TourDepartureRepository d, TourPhotoRepository p, TourHoldRepository h,
                                      AgencyDocumentRepository a) {
            return new TourService(t, d, p, h, a, mock(com.waylo.packagebookingservice.client.AuthAccessClient.class),
                    mock(com.waylo.packagebookingservice.client.AuthOrganizationClient.class), Clock.systemUTC(), 30,
                    mock(com.waylo.packagebookingservice.event.OutboxWriter.class));
        }
    }

    @BeforeAll
    static void start() {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(POSTGRES.getJdbcUrl());
        dataSource.setUsername(POSTGRES.getUsername());
        dataSource.setPassword(POSTGRES.getPassword());
        dataSource.setMaximumPoolSize(4);
        jdbc = new JdbcTemplate(dataSource);
        UUID agency = agency("APPROVED"), badAgency = agency("REJECTED");
        kapadokya3 = tour(agency, "Kapadokya: vadiler ve balon sabahı", "İstanbul", 3, "[\"Göreme\",\"Ürgüp\"]", 7000);
        departure(kapadokya3, 40, 6500, 20, "OPEN");
        departure(kapadokya3, 70, null, null, "GUARANTEED");
        kapadokya2 = tour(agency, "Kapadokya hafta sonu", "Ankara", 2, "[\"Göreme\"]", 4000);
        UUID dep = departure(kapadokya2, 45, null, 10, "OPEN");
        hold(kapadokya2, dep, 3, "CONFIRMED");
        hold(kapadokya2, dep, 2, "HELD");
        likya = tour(agency, "Likya yolu", "İzmir", 7, "[\"Kaş\",\"Fethiye\"]", 12000);
        departure(likya, 60, 11000, null, "OPEN");
        karadeniz = tour(agency, "Karadeniz yaylaları", "Trabzon", 5, "[\"Uzungöl\"]", 9000); // no departure on sale
        departure(karadeniz, 30, null, null, "CANCELLED");
        rejected = tour(badAgency, "Kapadokya ucuz", "İstanbul", 2, "[\"Göreme\"]", 100);
        departure(rejected, 40, null, null, "OPEN");
        ctx = new AnnotationConfigApplicationContext(Config.class);
        service = ctx.getBean(TourService.class);
    }

    @AfterAll
    static void stop() {
        if (ctx != null) ctx.close();
        if (dataSource != null) dataSource.close();
    }

    static UUID agency(String status) {
        UUID org = UUID.randomUUID();
        jdbc.update("INSERT INTO agency_documents (id, organization_id, type, document_number, status, file_name, content_type,"
                + " size_bytes, storage_key, uploaded_by) VALUES (?, ?, 'TURSAB_CERTIFICATE', 'A-1', ?, 'b.pdf', 'application/pdf', 1,"
                + " ?, ?)", UUID.randomUUID(), org, status, "k" + org.toString().substring(0, 8), UUID.randomUUID());
        // TOUR-TRUST-CONTRACT 1: the compulsory package tour insurance, valid around today (the grace day passes one day)
        jdbc.update("INSERT INTO agency_documents (id, organization_id, type, document_number, status, file_name, content_type,"
                + " size_bytes, storage_key, uploaded_by, insurer, valid_from, valid_until) VALUES (?, ?, 'PACKAGE_TOUR_INSURANCE', 'P-1',"
                + " 'APPROVED', 'p.pdf', 'application/pdf', 1, ?, ?, 'Sigorta', current_date - 1, current_date + 365)",
                UUID.randomUUID(), org, "p" + org.toString().substring(0, 8), UUID.randomUUID());
        return org;
    }

    static UUID tour(UUID org, String title, String city, int days, String places, int price) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO tours (id, organization_id, agency_name, status, title, summary, departure_city, days, nights,"
                + " places_json, price_adult, created_by, created_at, updated_at, published_at) VALUES (?, ?, 'Acente', 'PUBLISHED', ?,"
                + " 'Özet', ?, ?, ?, ?, ?, ?, now(), now(), now())", id, org, title, city, days, Math.max(0, days - 1), places,
                BigDecimal.valueOf(price), UUID.randomUUID());
        return id;
    }

    static UUID departure(UUID tour, int inDays, Integer price, Integer min, String state) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO tour_departures (id, tour_id, start_date, start_time, capacity, taken, state, min_people, price_adult)"
                + " VALUES (?, ?, ?, '08:00', 30, 0, ?, ?, ?)", id, tour, TODAY.plusDays(inDays), state, min,
                price == null ? null : BigDecimal.valueOf(price));
        return id;
    }

    static void hold(UUID tour, UUID dep, int places, String status) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO tour_holds (id, departure_id, tour_id, organization_id, order_id, customer_id, idempotency_key,"
                + " places, adults, children, total_amount, currency, passengers_json, status, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?,"
                + " ?, ?, 0, 1000, 'TRY', '[]', ?, now() + interval '1 hour')", id, dep, tour, UUID.randomUUID(), UUID.randomUUID(),
                UUID.randomUUID(), "k-" + id, places, places, status);
    }

    static TourDtos.PublicPage list(String to, Integer fromDays, Integer toDays, Integer minDays, Integer maxDays, Integer maxPrice, String sort) {
        return service.publicList(TourSearch.Query.of(null, to, fromDays == null ? null : TODAY.plusDays(fromDays).toString(),
                toDays == null ? null : TODAY.plusDays(toDays).toString(), minDays, maxDays,
                maxPrice == null ? null : BigDecimal.valueOf(maxPrice), sort), 0, 12);
    }

    static List<UUID> ids(TourDtos.PublicPage p) {
        return p.items().stream().map(TourDtos.PublicCard::id).toList();
    }

    @Test
    void withoutFiltersTheOldListStaysAndTheCountFitsTheCards() {
        var page = service.publicList((String) null, 0, 12);
        // the tour of the agency with a rejected TÜRSAB certificate is neither shown nor counted
        assertThat(ids(page)).containsExactly(kapadokya3, kapadokya2, likya, karadeniz);
        assertThat(page.total()).isEqualTo(4);
        var small = service.publicList((String) null, 1, 3);
        assertThat(ids(small)).containsExactly(karadeniz);
        assertThat(small.total()).isEqualTo(4);
    }

    @Test
    void placeTitleDatesDaysPriceAndSort() {
        assertThat(ids(list("kapadokya", null, null, null, null, null, null))).containsExactly(kapadokya3, kapadokya2);
        assertThat(ids(list("GOREME", null, null, null, null, null, null))).containsExactly(kapadokya3, kapadokya2);
        assertThat(ids(list("kaş", null, null, null, null, null, null))).containsExactly(likya);
        // a range keeps only tours with a departure on sale in it; the card shows the first one of the range
        var feb = list(null, 50, 80, null, null, null, null);
        assertThat(ids(feb)).containsExactly(likya, kapadokya3);
        assertThat(feb.items().get(1).nextDeparture()).isEqualTo(TODAY.plusDays(70));
        assertThat(feb.items().get(1).guaranteed()).isTrue();
        assertThat(feb.items().get(1).priceFrom()).isEqualByComparingTo("7000");
        assertThat(ids(list(null, null, null, 2, 3, null, null))).containsExactly(kapadokya3, kapadokya2);
        assertThat(ids(list(null, null, null, 7, null, null, null))).containsExactly(likya);
        assertThat(ids(list(null, null, null, null, null, 6500, null))).containsExactly(kapadokya3, kapadokya2);
        assertThat(ids(list(null, null, null, null, null, null, "price"))).containsExactly(kapadokya2, kapadokya3, karadeniz, likya);
        assertThat(ids(list(null, null, null, null, null, null, "duration"))).containsExactly(kapadokya2, kapadokya3, karadeniz, likya);
    }

    @Test
    void cardCarriesTheMinimumAndTheConfirmedPlaces() {
        var card = list("hafta sonu", null, null, null, null, null, null).items().get(0);
        assertThat(card.minPeople()).isEqualTo(10);
        assertThat(card.sold()).isEqualTo(3); // HELD places are not sold
        assertThat(card.guaranteed()).isFalse();
    }

    @Test
    void impossibleFiltersAre400WithTheField() {
        assertThatThrownBy(() -> TourSearch.Query.of(null, null, "2027-02-10", "2027-02-01", null, null, null, null))
                .isInstanceOfSatisfying(TourException.class, e -> assertThat(e.getMessage()).startsWith("dateTo"));
        assertThatThrownBy(() -> TourSearch.Query.of(null, null, null, null, null, null, BigDecimal.valueOf(-1), null))
                .hasMessageStartingWith("maxPrice");
        assertThatThrownBy(() -> TourSearch.Query.of(null, null, null, null, null, null, null, "cheap"))
                .hasMessageStartingWith("sort");
        assertThatThrownBy(() -> TourSearch.Query.of(null, null, "tomorrow", null, null, null, null, null))
                .hasMessageStartingWith("dateFrom");
    }

    @Test
    void placesAreOnlyWhatIsOnSale() {
        var names = service.publicPlaces().stream().map(TourDtos.PublicPlace::name).toList();
        assertThat(names).contains("Göreme", "Ürgüp", "Kaş", "Fethiye", "İstanbul", "Ankara", "İzmir")
                .doesNotContain("Uzungöl", "Trabzon"); // Karadeniz has nothing on sale
        assertThat(service.publicPlaces().get(0)).isEqualTo(new TourDtos.PublicPlace("Göreme", 2)); // rejected agency not counted
    }
}
