package com.waylo.hotelservice.report;

import com.waylo.hotelservice.report.ReportDtos.MonthReport;
import com.waylo.hotelservice.tenant.TenantAwareJpaDialect;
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
import org.springframework.context.annotation.Import;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.Statement;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** D123 4.3: the monthly report is computed from stored rows only (real PostgreSQL, own container). */
@Testcontainers
class ReportServiceIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static final UUID ORG = UUID.randomUUID();
    static final UUID HOTEL = UUID.randomUUID();
    static final UUID OTHER = UUID.randomUUID();
    static final UUID RT = UUID.randomUUID();
    static final UUID PLAN = UUID.randomUUID();
    static final UUID RT2 = UUID.randomUUID();
    static final UUID PLAN2 = UUID.randomUUID();

    static HikariDataSource dataSource;
    static AnnotationConfigApplicationContext ctx;

    @Configuration
    @EnableTransactionManagement
    @Import({ReportService.class, OutlookService.class})
    static class Config {
        @Bean DataSource dataSource() { return dataSource; }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds) {
            LocalContainerEntityManagerFactoryBean f = new LocalContainerEntityManagerFactoryBean();
            f.setDataSource(ds);
            f.setPersistenceProvider(new HibernatePersistenceProvider());
            f.setPackagesToScan("com.waylo.hotelservice.domain");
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
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            for (UUID[] h : List.of(new UUID[]{HOTEL, RT, PLAN}, new UUID[]{OTHER, RT2, PLAN2})) {
                s.execute("INSERT INTO hotels (id, name, city, country, address, star_rating, organization_id) VALUES ('" + h[0] + "', 'H', 'Antalya', 'TR', 'x', 3, '" + ORG + "')");
                s.execute("INSERT INTO room_types (id, hotel_id, code, name, max_adults, max_children, max_occupancy) VALUES ('" + h[1] + "', '" + h[0] + "', 'DBL', 'Double', 2, 0, 2)");
                s.execute("INSERT INTO rate_plans (id, hotel_id, code, name, meal_plan, cancellation_policy) VALUES ('" + h[2] + "', '" + h[0] + "', 'RO', 'Room only', 'ROOM_ONLY', 'NON_REFUNDABLE')");
            }
            // March 2027 for HOTEL: 31 nights x (allotment 10 - out of service 1) = 279 available; own sold 2 on two nights
            s.execute("INSERT INTO daily_inventory (id, hotel_id, room_type_id, stay_date, allotment, out_of_service, own_sold) "
                    + "SELECT gen_random_uuid(), '" + HOTEL + "', '" + RT + "', d, 10, 1, CASE WHEN d IN ('2027-03-10','2027-03-11') THEN 2 ELSE 0 END "
                    + "FROM generate_series(DATE '2027-03-01', DATE '2027-03-31', INTERVAL '1 day') d");
            // a night in April must not count
            s.execute("INSERT INTO daily_inventory (id, hotel_id, room_type_id, stay_date, allotment) VALUES (gen_random_uuid(), '" + HOTEL + "', '" + RT + "', '2027-04-01', 10)");
            // confirmed: 2 rooms, 31.03 -> 02.04 (only the night of 31.03 is in March): 3000 per night for both rooms
            hold(s, HOTEL, RT, PLAN, "2027-03-31", "2027-04-02", 2, "CONFIRMED", "2027-03-01", new String[]{"2027-03-31", "2027-04-01"}, "3000");
            // confirmed: 1 room 05.03 -> 07.03, confirmed 40 days before
            hold(s, HOTEL, RT, PLAN, "2027-03-05", "2027-03-07", 1, "CONFIRMED", "2027-01-24", new String[]{"2027-03-05", "2027-03-06"}, "1500");
            // cancelled after confirmation, and a mere expired hold: only the first is a cancellation, neither is revenue
            hold(s, HOTEL, RT, PLAN, "2027-03-20", "2027-03-21", 1, "RELEASED", "2027-03-01", new String[]{"2027-03-20"}, "999");
            hold(s, HOTEL, RT, PLAN, "2027-03-22", "2027-03-23", 1, "EXPIRED", null, new String[]{"2027-03-22"}, "999");
            // another hotel of the same organization: excluded from a single hotel report
            hold(s, OTHER, RT2, PLAN2, "2027-03-05", "2027-03-06", 1, "CONFIRMED", "2027-03-04", new String[]{"2027-03-05"}, "777");
            // D137 outlook: HOTEL has prices for 01.-14.03 only, and closed 20.-21.03 itself (stop sell, not reported)
            s.execute("INSERT INTO daily_rates (id, hotel_id, room_type_id, rate_plan_id, stay_date, occupancy, amount, currency) "
                    + "SELECT gen_random_uuid(), '" + HOTEL + "', '" + RT + "', '" + PLAN + "', d, 2, 1500, 'TRY' "
                    + "FROM generate_series(DATE '2027-03-01', DATE '2027-03-14', INTERVAL '1 day') d");
            s.execute("UPDATE daily_inventory SET stop_sell = true WHERE hotel_id = '" + HOTEL + "' AND stay_date IN ('2027-03-20', '2027-03-21')");
        }
        ctx = new AnnotationConfigApplicationContext(Config.class);
    }

    private static void hold(Statement s, UUID hotel, UUID rt, UUID plan, String in, String out, int rooms, String status, String confirmed,
                             String[] nights, String perNight) throws Exception {
        UUID q = UUID.randomUUID();
        s.execute("INSERT INTO hotel_quotes (id, hotel_id, room_type_id, rate_plan_id, check_in, check_out, rooms, adults, occupancy, currency, "
                + "total_amount, meal_plan, cancellation_policy, room_type_code, room_type_name, rate_plan_code, rate_plan_name, expires_at, principal_user_id) "
                + "VALUES ('" + q + "', '" + hotel + "', '" + rt + "', '" + plan + "', '" + in + "', '" + out + "', " + rooms + ", " + rooms + ", " + rooms
                + ", 'TRY', 1, 'ROOM_ONLY', 'NON_REFUNDABLE', 'DBL', 'Double', 'RO', 'Room only', NOW(), gen_random_uuid())");
        for (String n : nights) {
            s.execute("INSERT INTO hotel_quote_nights (id, quote_id, stay_date, amount, currency) VALUES (gen_random_uuid(), '" + q + "', '" + n + "', " + perNight + ", 'TRY')");
        }
        s.execute("INSERT INTO hotel_holds (id, quote_id, hotel_id, room_type_id, rate_plan_id, check_in, check_out, rooms, status, idempotency_key, "
                + "principal_user_id, currency, total_amount, expires_at, confirmed_at) VALUES (gen_random_uuid(), '" + q + "', '" + hotel + "', '" + rt + "', '"
                + plan + "', '" + in + "', '" + out + "', " + rooms + ", '" + status + "', '" + q + "', gen_random_uuid(), 'TRY', 1, NOW(), "
                + (confirmed == null ? "NULL" : "'" + confirmed + " 12:00'") + ")");
    }

    @AfterAll
    static void tearDown() {
        if (ctx != null) ctx.close();
        if (dataSource != null) dataSource.close();
    }

    @Test
    void marchOfOneHotel() {
        MonthReport r = ctx.getBean(ReportService.class).month(List.of(HOTEL), YearMonth.of(2027, 3));
        assertThat(r.availableNights()).isEqualTo(279);
        assertThat(r.ownSoldNights()).isEqualTo(4);
        assertThat(r.wayloSoldNights()).isEqualTo(2 + 2); // 2 rooms x 1 night in March + 1 room x 2 nights
        assertThat(r.soldNights()).isEqualTo(8);
        assertThat(r.occupancyPercent()).isEqualByComparingTo("2.9"); // 8 / 279
        assertThat(r.guestPaidRevenue()).hasSize(1);
        assertThat(r.guestPaidRevenue().get(0).amount()).isEqualByComparingTo("6000"); // 3000 + 1500 + 1500
        assertThat(r.guestPaidPerSoldNight().get(0).amount()).isEqualByComparingTo("1500"); // 6000 / 4
        assertThat(r.guestPaidPerAvailableNight().get(0).amount()).isEqualByComparingTo("21.51"); // 6000 / 279
        assertThat(r.wayloBookings()).isEqualTo(2);
        assertThat(r.cancellations()).isEqualTo(1);
        assertThat(r.leadTime().stream().mapToInt(ReportDtos.LeadTimeBucket::bookings).toArray()).containsExactly(0, 0, 1, 1, 0);
    }

    @Test
    void chainAddsHotelsButKeepsMonthBoundaries() {
        MonthReport r = ctx.getBean(ReportService.class).month(List.of(HOTEL, OTHER), YearMonth.of(2027, 3));
        assertThat(r.guestPaidRevenue().get(0).amount()).isEqualByComparingTo("6777");
        assertThat(r.wayloSoldNights()).isEqualTo(5);
        MonthReport april = ctx.getBean(ReportService.class).month(List.of(HOTEL), YearMonth.of(2027, 4));
        assertThat(april.availableNights()).isEqualTo(10);
        assertThat(april.guestPaidRevenue().get(0).amount()).isEqualByComparingTo("3000");
        assertThat(april.wayloBookings()).isZero(); // counted in the month of arrival
    }

    @Test
    void outlook_nightsNotForSaleAreRangesWithTheirReason_ownerClosedNightsAreNot() {
        OutlookService.Outlook o = ctx.getBean(OutlookService.class).outlook(
                OutlookService.ordered(Map.of(HOTEL, "A Otel", OTHER, "B Otel")), java.time.LocalDate.of(2027, 3, 1), 31);
        OutlookService.HotelOutlook a = o.hotels().get(0);
        assertThat(a.name()).isEqualTo("A Otel");
        assertThat(a.closed()).extracting(r -> r.from() + "/" + r.to() + "/" + r.reason())
                .containsExactly("2027-03-15/2027-03-19/NO_PRICE", "2027-03-22/2027-03-31/NO_PRICE");
        assertThat(a.availableNights()).isEqualTo(279 - 2 * 9); // the two closed nights do not count as available
        assertThat(a.ownNights()).isEqualTo(4);
        assertThat(a.revenue().get(0).amount()).isEqualByComparingTo("6000");
        OutlookService.HotelOutlook b = o.hotels().get(1);
        assertThat(b.closed()).extracting(OutlookService.ClosedRange::nights, OutlookService.ClosedRange::reason)
                .containsExactly(org.assertj.core.groups.Tuple.tuple(31, OutlookService.Reason.NO_ROOMS));
    }

    @Test
    void csvIsTurkishExcelFriendly() {
        MonthReport r = ctx.getBean(ReportService.class).month(List.of(HOTEL), YearMonth.of(2027, 3));
        String csv = ReportCsv.of("Deniz; Otel", r);
        assertThat(csv).startsWith("\uFEFFRapor;Değer;Para birimi;Formül\r\n");
        assertThat(csv).contains("\"Deniz; Otel\"");
        assertThat(csv).contains("Doluluk (%);2,9;;");
        assertThat(csv).contains("Konuğun ödediği tutar (Waylo satışları, komisyon düşülmeden);6000,00;TRY;");
        assertThat(ReportCsv.cell("=HYPERLINK(1)")).isEqualTo("'=HYPERLINK(1)");
        assertThat(ReportCsv.cell("-12,5")).isEqualTo("-12,5");
    }
}
