package com.waylo.authservice;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * BUSINESS-STAFF-CONTRACT (D128): all auth migrations from V1 on a real PostgreSQL, then V19's rules: ORGANIZATION_STAFF is
 * stored with scope ORGANIZATION, refused with scope HOTEL; an unknown role is still refused.
 */
@Testcontainers
class OrganizationStaffMigrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    private static String insertAssignment(UUID membership, UUID org, String role, String scopeType, UUID scopeId) {
        return "INSERT INTO role_assignments (membership_id, organization_id, role, scope_type, scope_id) VALUES ('"
                + membership + "', '" + org + "', '" + role + "', '" + scopeType + "', '" + scopeId + "')";
    }

    @Test
    void organizationStaffIsStoredOnTheOrganization_andRefusedOnAHotel() throws SQLException {
        var result = Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        assertThat(result.success).isTrue();

        UUID user = UUID.randomUUID(), org = UUID.randomUUID(), membership = UUID.randomUUID();
        try (Connection c = DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
             Statement st = c.createStatement()) {
            st.execute("INSERT INTO users (id, first_name, last_name, email, password) VALUES ('" + user + "', 'Ali', 'Kaya', 'ali@example.test', 'x')");
            st.execute("INSERT INTO organizations (id, name, business_type) VALUES ('" + org + "', 'Kaya Oto', 'CAR_RENTAL')");
            st.execute("INSERT INTO organization_memberships (id, user_id, organization_id) VALUES ('" + membership + "', '" + user + "', '" + org + "')");

            st.execute(insertAssignment(membership, org, "ORGANIZATION_STAFF", "ORGANIZATION", org));
            var rs = st.executeQuery("SELECT count(*) FROM role_assignments WHERE role = 'ORGANIZATION_STAFF'");
            rs.next();
            assertThat(rs.getInt(1)).isEqualTo(1);

            assertThatThrownBy(() -> st.execute(insertAssignment(membership, org, "ORGANIZATION_STAFF", "HOTEL", UUID.randomUUID())))
                    .isInstanceOf(SQLException.class).hasMessageContaining("chk_organization_staff_scope");
            assertThatThrownBy(() -> st.execute(insertAssignment(membership, org, "SOMEBODY", "ORGANIZATION", org)))
                    .isInstanceOf(SQLException.class).hasMessageContaining("chk_role_assignment_role");
            // the hotel roles are untouched
            st.execute(insertAssignment(membership, org, "HOTEL_STAFF", "HOTEL", UUID.randomUUID()));
        }
    }
}
