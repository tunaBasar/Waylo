package com.waylo.hotelservice.tenant;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * LEGACY-ARCHIVE-CONTRACT.md sec. 3: V19 on top of V1..V18 with org-less hotels, SUSPENDED copies and normal hotels
 * archives exactly the right rows, leaves the others untouched, sets NOT NULL and is safe to run again.
 */
@Testcontainers
class LegacyArchiveMigrationIntegrationTest {

    static final String ARCHIVE_ORG = "5a1e7a2c-0000-4000-8000-000000000001";

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID ORG = UUID.randomUUID();
    static final UUID LEGACY_DUBAI = UUID.randomUUID();
    static final UUID LEGACY_DUBAI_2 = UUID.randomUUID();
    static final UUID LEGACY_OTHER_CITY = UUID.randomUUID();
    static final UUID COPY_DUBAI = UUID.randomUUID();
    static final UUID SUSPENDED_WITH_ROOMS = UUID.randomUUID();
    static final UUID SUSPENDED_OTHER_NAME = UUID.randomUUID();
    static final UUID PUBLISHED_SAME_NAME = UUID.randomUUID();
    static final UUID NORMAL = UUID.randomUUID();

    @BeforeAll
    static void migrate() throws Exception {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").target("18").load().migrate();
        try (Connection c = connection(); Statement s = c.createStatement()) {
            insertHotel(s, LEGACY_DUBAI, "Dubai Marina Resort", "Dubai", "NULL", "PUBLISHED");
            insertHotel(s, LEGACY_DUBAI_2, "Dubai Marina Resort", "Dubai", "NULL", "PUBLISHED");
            insertHotel(s, LEGACY_OTHER_CITY, "Le Parisien Hotel", "Paris", "NULL", "PUBLISHED");
            insertHotel(s, COPY_DUBAI, "Dubai Marina Resort", "Dubai", "'" + ORG + "'", "SUSPENDED");
            insertHotel(s, SUSPENDED_WITH_ROOMS, "Dubai Marina Resort", "Dubai", "'" + ORG + "'", "SUSPENDED");
            insertHotel(s, SUSPENDED_OTHER_NAME, "Unrelated Hotel", "Dubai", "'" + ORG + "'", "SUSPENDED");
            insertHotel(s, PUBLISHED_SAME_NAME, "Le Parisien Hotel", "Paris", "'" + ORG + "'", "PUBLISHED");
            insertHotel(s, NORMAL, "Normal Hotel", "Antalya", "'" + ORG + "'", "PUBLISHED");
            s.execute("INSERT INTO room_types (id, hotel_id, code, name, max_adults, max_children, max_occupancy) VALUES ('"
                    + UUID.randomUUID() + "', '" + SUSPENDED_WITH_ROOMS + "', 'DBL', 'Double', 2, 0, 2)");
        }
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").target("19").load().migrate();
    }

    @Test
    void orgLessHotelsMoveToArchiveOrganisationAndAreArchived() throws Exception {
        for (UUID id : new UUID[] {LEGACY_DUBAI, LEGACY_DUBAI_2, LEGACY_OTHER_CITY}) {
            assertThat(query("SELECT organization_id || '/' || publication_status FROM hotels WHERE id = '" + id + "'"))
                    .isEqualTo(ARCHIVE_ORG + "/ARCHIVED");
        }
        assertThat(query("SELECT count(*) FROM hotels WHERE organization_id IS NULL")).isEqualTo("0");
    }

    @Test
    void onlyUnsellableSameNameCopiesAreArchivedAndKeepTheirOrganisation() throws Exception {
        assertThat(query("SELECT organization_id || '/' || publication_status FROM hotels WHERE id = '" + COPY_DUBAI + "'"))
                .isEqualTo(ORG + "/ARCHIVED");
        assertThat(status(SUSPENDED_WITH_ROOMS)).isEqualTo("SUSPENDED");
        assertThat(status(SUSPENDED_OTHER_NAME)).isEqualTo("SUSPENDED");
        assertThat(status(PUBLISHED_SAME_NAME)).isEqualTo("PUBLISHED");
        assertThat(status(NORMAL)).isEqualTo("PUBLISHED");
    }

    @Test
    void organizationIdIsNotNullAndRerunIsSafe() throws Exception {
        assertThat(query("SELECT is_nullable FROM information_schema.columns WHERE table_name = 'hotels' AND column_name = 'organization_id'"))
                .isEqualTo("NO");
        try (Connection c = connection(); Statement s = c.createStatement()) {
            assertThatThrownBy(() -> insertHotel(s, UUID.randomUUID(), "X", "Y", "NULL", "DRAFT"))
                    .isInstanceOf(SQLException.class);
        }
        long decisionsBefore = Long.parseLong(query("SELECT count(*) FROM hotel_publication_decisions WHERE reason LIKE 'V19 legacy archive%'"));
        assertThat(decisionsBefore).isEqualTo(4); // 3 org-less hotels + 1 copy
        String sql = new String(getClass().getResourceAsStream("/db/migration/V19__legacy_archive.sql").readAllBytes(),
                StandardCharsets.UTF_8);
        try (Connection c = connection(); Statement s = c.createStatement()) {
            s.execute(sql);
        }
        assertThat(query("SELECT count(*) FROM hotel_publication_decisions WHERE reason LIKE 'V19 legacy archive%'"))
                .isEqualTo("4");
        assertThat(status(NORMAL)).isEqualTo("PUBLISHED");
        assertThat(status(SUSPENDED_WITH_ROOMS)).isEqualTo("SUSPENDED");
    }

    private static String status(UUID id) throws SQLException {
        return query("SELECT publication_status FROM hotels WHERE id = '" + id + "'");
    }

    private static Connection connection() throws SQLException {
        return DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    }

    private static String query(String sql) throws SQLException {
        try (Connection c = connection(); Statement s = c.createStatement(); var rs = s.executeQuery(sql)) {
            rs.next();
            return rs.getString(1);
        }
    }

    private static void insertHotel(Statement s, UUID id, String name, String city, String org, String status) throws SQLException {
        s.execute("INSERT INTO hotels (id, name, city, country, address, star_rating, active, organization_id, publication_status, published_at) VALUES ('"
                + id + "', '" + name + "', '" + city + "', 'X', 'x', 3, true, " + org + ", '" + status + "', "
                + ("PUBLISHED".equals(status) ? "now()" : "NULL") + ")");
    }
}
