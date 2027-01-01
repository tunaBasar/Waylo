package com.waylo.paymentservice.service;

import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.hibernate.SessionFactory;
import org.hibernate.jpa.HibernatePersistenceProvider;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * D136 month end on a real PostgreSQL (own container, real migrations): opening plus the month's movements is the closing
 * to the kuruş, the companies add up to the whole SUPPLIER_PAYABLE ledger, and 200 companies cost as many statements as 20.
 */
@Testcontainers
class MonthEndServiceIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static HikariDataSource dataSource;
    static EntityManagerFactory emf;
    static TransactionTemplate tx;
    static MonthEndService service;
    /** 2027-01-15 12:00 Istanbul: December is over, January is open. */
    static final Instant NOW = Instant.parse("2027-01-15T09:00:00Z");
    static final UUID KAYA = UUID.randomUUID();
    static final UUID NO_PROFILE = UUID.randomUUID();

    @BeforeAll
    static void setUp() throws Exception {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").load().migrate();
        dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(POSTGRES.getJdbcUrl());
        dataSource.setUsername(POSTGRES.getUsername());
        dataSource.setPassword(POSTGRES.getPassword());
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            // Kaya Oto: 1.070,01 released in November (opening of December), 2.140,02 released in December, a 100,00 debit in December
            item(s, KAYA, "2026-11-20T10:00:00Z", "1200.01", "120.00", "10.00", "1070.01");
            item(s, KAYA, "2026-12-10T10:00:00Z", "2400.02", "240.00", "20.00", "2140.02");
            s.execute("INSERT INTO payout_ledger (id, group_id, organization_id, entry_type, payable_delta, currency, idempotency_key, reference, created_by, created_at)"
                    + " VALUES (gen_random_uuid(), gen_random_uuid(), '" + KAYA + "', 'ADJUSTMENT_DEBIT', -100.00, 'TRY', 'adj-" + KAYA + "', 'Hasar', gen_random_uuid(), '2026-12-20T10:00:00Z')");
            profile(s, KAYA, "Kaya Oto Kiralama Ltd.");
            item(s, NO_PROFILE, "2026-12-05T10:00:00Z", "1000.00", "100.00", "0", "900.00");
            for (int i = 0; i < 20; i++) item(s, UUID.randomUUID(), "2026-10-05T10:00:00Z", "100.00", "10.00", "0", "90.00");
        }
        LocalContainerEntityManagerFactoryBean factory = new LocalContainerEntityManagerFactoryBean();
        factory.setDataSource(dataSource);
        factory.setPersistenceProvider(new HibernatePersistenceProvider());
        factory.setPackagesToScan("com.waylo.paymentservice.domain");
        factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none", "hibernate.generate_statistics", "true"));
        factory.afterPropertiesSet();
        emf = factory.getObject();
        tx = new TransactionTemplate(new JpaTransactionManager(emf));
        service = new MonthEndService(SharedEntityManagerCreator.createSharedEntityManager(emf), Clock.fixed(NOW, ZoneOffset.UTC));
    }

    /** A released item: escrow row and its SUPPLIER_PAYABLE credit (net of commission and withholding). */
    static void item(Statement s, UUID org, String at, String gross, String commission, String withholding, String net) throws Exception {
        UUID intent = UUID.randomUUID(), order = UUID.randomUUID(), item = UUID.randomUUID();
        s.execute("INSERT INTO payment_intents (id, order_id, customer_id, amount, currency, status, provider, idempotency_key) VALUES ('"
                + intent + "', '" + order + "', gen_random_uuid(), " + gross + ", 'TRY', 'RELEASED', 'TEST', 'k-" + intent + "')");
        BigDecimal supplier = new BigDecimal(gross).subtract(new BigDecimal(commission)).subtract(new BigDecimal(withholding));
        s.execute("INSERT INTO escrow_items (id, payment_intent_id, order_id, order_item_id, vertical, supplier_organization_id, gross_amount,"
                + " charged_amount, commission_rate, commission_amount, supplier_amount, withholding_tax_amount, currency, status, release_trigger,"
                + " held_at, released_at) VALUES (gen_random_uuid(), '" + intent + "', '" + order + "', '" + item + "', 'CAR', '" + org + "', "
                + gross + ", " + gross + ", 0.1, " + commission + ", " + supplier + ", " + withholding + ", 'TRY', 'RELEASED', 'REDEMPTION', '"
                + at + "', '" + at + "')");
        s.execute("INSERT INTO ledger_entries (entry_id, group_id, occurred_at, order_id, order_item_id, account, credit_amount, currency, correlation_id)"
                + " VALUES (gen_random_uuid(), gen_random_uuid(), '" + at + "', '" + order + "', '" + item + "', 'SUPPLIER_PAYABLE', " + net + ", 'TRY', gen_random_uuid())");
    }

    static void profile(Statement s, UUID org, String title) throws Exception {
        s.execute("INSERT INTO payout_profiles (id, organization_id, legal_form, legal_title, contact_first_name, contact_last_name,"
                + " identity_ciphertext, identity_last4, tax_office, tax_number_ciphertext, tax_number_last4, address, city, email, gsm_number, status, created_by, updated_by)"
                + " VALUES (gen_random_uuid(), '" + org + "', 'LIMITED_OR_JOINT_STOCK_COMPANY', '" + title + "', 'Ali', 'Kaya', 'x', '1234', 'Antalya',"
                + " 'y', '5678', 'Adres', 'Antalya', 'a@example.com', '+905551112233', 'ACTIVE', gen_random_uuid(), gen_random_uuid())");
    }

    @AfterAll
    static void tearDown() {
        if (emf != null) emf.close();
        if (dataSource != null) dataSource.close();
    }

    static long statements(Runnable r) {
        Statistics st = emf.unwrap(SessionFactory.class).getStatistics();
        st.clear();
        r.run();
        return st.getPrepareStatementCount();
    }

    @Test
    void openingPlusMovementsIsTheClosingAndTheCompaniesAddUpToTheLedger() {
        MonthEndService.Statement dec = tx.execute(x -> service.statement(YearMonth.of(2026, 12)));
        assertThat(dec.monthOpen()).isFalse();
        MonthEndService.Row kaya = dec.rows().stream().filter(r -> r.organizationId().equals(KAYA)).findFirst().orElseThrow();
        assertThat(kaya.legalTitle()).isEqualTo("Kaya Oto Kiralama Ltd.");
        assertThat(kaya.taxIdMissing()).isFalse();
        assertThat(kaya.opening()).isEqualByComparingTo("1070.01");
        assertThat(kaya.sales()).isEqualByComparingTo("2400.02");
        assertThat(kaya.commission()).isEqualByComparingTo("240.00");
        assertThat(kaya.withholding()).isEqualByComparingTo("20.00");
        assertThat(kaya.released()).isEqualByComparingTo("2140.02");
        assertThat(kaya.adjustments()).isEqualByComparingTo("-100.00");
        assertThat(kaya.closing()).isEqualByComparingTo("3110.03"); // 1.070,01 + 2.140,02 - 100,00
        assertThat(kaya.toPay()).isEqualByComparingTo("3110.03");
        assertThat(kaya.balanced()).isTrue();
        MonthEndService.Row missing = dec.rows().stream().filter(r -> r.organizationId().equals(NO_PROFILE)).findFirst().orElseThrow();
        assertThat(missing.taxIdMissing()).isTrue();
        assertThat(dec.totals()).singleElement().satisfies(t -> {
            assertThat(t.matchesLedger()).isTrue();
            assertThat(t.closing()).isEqualByComparingTo(dec.rows().stream().map(MonthEndService.Row::closing).reduce(BigDecimal.ZERO, BigDecimal::add));
        });
        assertThat(tx.execute(x -> service.statement(YearMonth.of(2027, 1))).monthOpen()).isTrue();
        String csv = new String(MonthEndService.csv(dec), java.nio.charset.StandardCharsets.UTF_8);
        assertThat(csv).startsWith("\uFEFFAy;Unvan;").contains("Kaya Oto Kiralama Ltd.;" + KAYA + ";TRY;1070,01;2400,02;240,00;20,00;2140,02;0,00;-100,00");
    }

    @Test
    void oneCompanyByItemAndWhoWaitsForMoney() {
        MonthEndService.Detail d = tx.execute(x -> service.detail(YearMonth.of(2026, 12), KAYA));
        assertThat(d.items()).singleElement().satisfies(i -> assertThat(i.net()).isEqualByComparingTo("2140.02"));
        assertThat(d.payoutLedger()).singleElement().satisfies(l -> assertThat(l.type()).isEqualTo("ADJUSTMENT_DEBIT"));
        List<MonthEndService.Waiting> w = tx.execute(x -> service.waiting());
        MonthEndService.Waiting kaya = w.stream().filter(x -> x.organizationId().equals(KAYA)).findFirst().orElseThrow();
        assertThat(kaya.releasedOpen()).isEqualByComparingTo("3110.03");
        assertThat(kaya.since()).isEqualTo(LocalDate.of(2026, 11, 20)); // the December credit alone does not cover it
        assertThat(kaya.late()).isTrue();
        assertThat(kaya.bankAccountStatus()).isNull();
        assertThat(kaya.openRequestStatus()).isNull();
        assertThat(MonthEndService.businessDaysBetween(LocalDate.of(2027, 1, 8), LocalDate.of(2027, 1, 15))).isEqualTo(5);
    }

    @Test
    void manyCompaniesCostAsManyStatementsAsFew() throws Exception {
        long few = statements(() -> tx.execute(x -> service.statement(YearMonth.of(2026, 10))));
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            for (int i = 0; i < 180; i++) item(s, UUID.randomUUID(), "2026-10-06T10:00:00Z", "100.00", "10.00", "0", "90.00");
        }
        long many = statements(() -> tx.execute(x -> service.statement(YearMonth.of(2026, 10))));
        assertThat(many).isEqualTo(few).isLessThanOrEqualTo(6);
        long waiting = statements(() -> tx.execute(x -> service.waiting()));
        assertThat(waiting).isLessThanOrEqualTo(10);
    }
}
