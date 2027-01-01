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
            okansRows(s);
        }
        LocalContainerEntityManagerFactoryBean factory = new LocalContainerEntityManagerFactoryBean();
        factory.setDataSource(dataSource);
        factory.setPersistenceProvider(new HibernatePersistenceProvider());
        factory.setPackagesToScan("com.waylo.paymentservice.domain");
        factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "none", "hibernate.generate_statistics", "true"));
        factory.afterPropertiesSet();
        emf = factory.getObject();
        tx = new TransactionTemplate(new JpaTransactionManager(emf));
        var shared = SharedEntityManagerCreator.createSharedEntityManager(emf);
        var repos = new org.springframework.data.jpa.repository.support.JpaRepositoryFactory(shared);
        // the balance code of "Kazançlar" and of payouts itself, not a copy
        PayoutBalanceService balances = new PayoutBalanceService(repos.getRepository(com.waylo.paymentservice.repository.EscrowItemRepository.class),
                repos.getRepository(com.waylo.paymentservice.repository.PayoutLedgerRepository.class),
                repos.getRepository(com.waylo.paymentservice.repository.PartnerPayoutRepository.class),
                repos.getRepository(com.waylo.paymentservice.repository.PartnerBankAccountRepository.class), new com.waylo.paymentservice.config.PayoutSettings());
        service = new MonthEndService(shared, Clock.fixed(NOW, ZoneOffset.UTC), balances);
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            realShapes(s);
        }
    }

    static final UUID BUS_TEST = UUID.randomUUID(), BUS_OTHER = UUID.randomUUID(), FLEET = UUID.randomUUID(), FLIGHTS = UUID.randomUUID();

    /**
     * D136 (Okan 01.01.2027), December in the shapes of the live rows that did not add up: Bus Test (a used ticket and one
     * cancelled into an open ticket, no credit), Bus Other (Waylo paid a 50,00 discount: sales at the share price 600,00),
     * Bereket Filo (no-show the provider transferred to the company itself) and the flight seller (a ticketed DUFFEL item,
     * airline money on SUPPLIER_SETTLEMENT).
     */
    static void okansRows(Statement s) throws Exception {
        item(s, BUS_TEST, "2026-12-31T10:00:00Z", "1000.00", "80.00", "8.33", "911.67");
        // the ledger is append only: the open-ticket item never had a SUPPLIER_PAYABLE credit (net null)
        UUID open = item(s, BUS_TEST, UUID.randomUUID(), "BUS", "RELEASED", "2026-12-31T11:00:00Z", "500.00", "40.00", "4.17", null);
        s.execute("UPDATE escrow_items SET settlement_reason = 'CANCEL_OPEN_TICKET', withholding_reversed_at = '2026-12-31T11:00:00Z' WHERE order_item_id = '" + open + "'");
        item(s, BUS_OTHER, "2026-12-31T10:00:00Z", "400.00", "32.00", "3.33", "364.67");
        UUID disc = item(s, BUS_OTHER, UUID.randomUUID(), "BUS", "RELEASED", "2026-12-31T10:00:00Z", "600.00", "48.00", "5.00", "547.00");
        s.execute("UPDATE escrow_items SET charged_amount = 550.00, discount_amount = 50.00, discount_funded_by = 'PLATFORM' WHERE order_item_id = '" + disc + "'");
        UUID noShow = item(s, FLEET, UUID.randomUUID(), "CAR", "RELEASED", "2026-12-31T10:00:00Z", "2600.00", "260.00", "21.67", "2318.33");
        s.execute("UPDATE escrow_items SET settlement_reason = 'NO_SHOW', provider_settled_amount = 2318.33 WHERE order_item_id = '" + noShow + "'");
        s.execute("WITH g AS (SELECT gen_random_uuid() id) INSERT INTO ledger_entries (entry_id, group_id, occurred_at, order_id, order_item_id, account, debit_amount, credit_amount, currency, correlation_id)"
                + " SELECT gen_random_uuid(), g.id, '2026-12-31T10:00:01Z', e.order_id, e.order_item_id, a.acc, a.d, a.c, 'TRY', gen_random_uuid()"
                + " FROM escrow_items e, g, (VALUES ('SUPPLIER_PAYABLE', 2318.33, 0), ('SUPPLIER_PAID', 0, 2318.33)) a(acc, d, c) WHERE e.order_item_id = '" + noShow + "'");
        item(s, FLIGHTS, "2026-12-15T10:00:00Z", "12530.00", "0", "0", "12530.00");
        UUID duffel = item(s, FLIGHTS, UUID.randomUUID(), "FLIGHT", "RELEASED", "2026-12-15T10:00:00Z", "30000.00", "0", "0", null);
        s.execute("UPDATE escrow_items SET settlement_reason = 'TICKETING' WHERE order_item_id = '" + duffel + "'");
        s.execute("INSERT INTO ledger_entries (entry_id, group_id, occurred_at, order_id, order_item_id, account, credit_amount, currency, correlation_id)"
                + " SELECT gen_random_uuid(), gen_random_uuid(), '2026-12-15T10:00:00Z', order_id, order_item_id, 'SUPPLIER_SETTLEMENT', 30000.00, 'TRY', gen_random_uuid()"
                + " FROM escrow_items WHERE order_item_id = '" + duffel + "'");
    }

    @Test
    void okansRows_salesMinusCommissionMinusWithholdingIsReleased_andWhatIsNotIncomeIsShownApart() {
        MonthEndService.Statement dec = tx.execute(x -> service.statement(YearMonth.of(2026, 12)));
        java.util.function.Function<UUID, MonthEndService.Row> row = id -> dec.rows().stream().filter(r -> r.organizationId().equals(id)).findFirst().orElseThrow();
        assertThat(dec.rows()).allSatisfy(r -> assertThat(r.salesAddUp()).as("%s", r.organizationId()).isTrue());
        MonthEndService.Row bus = row.apply(BUS_TEST);
        assertThat(bus.sales()).isEqualByComparingTo("1000.00");
        assertThat(bus.released()).isEqualByComparingTo("911.67");
        assertThat(bus.cancelledSales()).isEqualByComparingTo("500.00");
        MonthEndService.Row other = row.apply(BUS_OTHER);
        assertThat(other.sales()).isEqualByComparingTo("1000.00");
        assertThat(other.wayloDiscount()).isEqualByComparingTo("50.00");
        assertThat(other.released()).isEqualByComparingTo("911.67");
        MonthEndService.Row fleet = row.apply(FLEET);
        assertThat(fleet.providerTransferred()).isEqualByComparingTo("2318.33");
        assertThat(fleet.ledgerDebits()).isEqualByComparingTo("2318.33");
        assertThat(fleet.closing()).isEqualByComparingTo("0.00");
        MonthEndService.Row flights = row.apply(FLIGHTS);
        assertThat(flights.sales()).isEqualByComparingTo("12530.00");
        assertThat(flights.airlineSettled()).isEqualByComparingTo("30000.00");
        assertThat(flights.closing()).isEqualByComparingTo("12530.00");
        assertThat(tx.execute(x -> service.detail(YearMonth.of(2026, 12), BUS_TEST)).items())
                .anySatisfy(i -> assertThat(i.settlementReason()).isEqualTo("CANCEL_OPEN_TICKET"));
    }

    /** D136 4: the downloaded file read back the way Excel reads it (BOM, ';', decimal comma) adds up to the page. */
    @Test
    void theCsvReadBackAddsUpToThePage() {
        MonthEndService.Statement dec = tx.execute(x -> service.statement(YearMonth.of(2026, 12)));
        String csv = new String(MonthEndService.csv(dec), java.nio.charset.StandardCharsets.UTF_8);
        assertThat(csv).startsWith("\uFEFF");
        String[] lines = csv.substring(1).split("\r\n");
        List<String> header = List.of(lines[0].split(";", -1));
        java.util.function.BiFunction<String[], String, BigDecimal> col = (cells, name) -> new BigDecimal(cells[header.indexOf(name)].replace(',', '.'));
        assertThat(lines).hasSize(dec.rows().size() + 1);
        BigDecimal closing = BigDecimal.ZERO, released = BigDecimal.ZERO, opening = BigDecimal.ZERO;
        for (int i = 1; i < lines.length; i++) {
            String[] c = lines[i].split(";", -1);
            assertThat(c).hasSize(header.size());
            MonthEndService.Row r = dec.rows().get(i - 1);
            assertThat(c[header.indexOf("Firma kimliği")]).isEqualTo(r.organizationId().toString());
            // the two statement rules, in the file itself
            assertThat(col.apply(c, "Satış").subtract(col.apply(c, "Komisyon")).subtract(col.apply(c, "Stopaj")))
                    .isEqualByComparingTo(col.apply(c, "Serbest kalan hakediş"));
            assertThat(col.apply(c, "Açılış").add(col.apply(c, "Serbest kalan hakediş")).subtract(col.apply(c, "Hesaptan düşülen"))
                    .add(col.apply(c, "Düzeltme")).subtract(col.apply(c, "Ödemeye ayrılan"))).isEqualByComparingTo(col.apply(c, "Kapanış"));
            assertThat(col.apply(c, "Ödenecek")).isEqualByComparingTo(r.toPay());
            assertThat(col.apply(c, "Borç")).isEqualByComparingTo(r.debt());
            closing = closing.add(col.apply(c, "Kapanış"));
            released = released.add(col.apply(c, "Serbest kalan hakediş"));
            opening = opening.add(col.apply(c, "Açılış"));
        }
        MonthEndService.Total t = dec.totals().get(0);
        assertThat(closing).isEqualByComparingTo(t.closing());
        assertThat(released).isEqualByComparingTo(t.released());
        assertThat(opening).isEqualByComparingTo(t.opening());
    }

    static final UUID SHAPES = UUID.randomUUID();
    static final UUID MISMATCH = UUID.randomUUID();

    /**
     * January 2027 (the running month) in the shapes of real data: a split order (two payers, two items of one order), an item
     * cancelled after its release (refunded, ledger debit), a car extra after the return (payout ledger credit), a tour with a
     * cancellation fee (only the fee is released), an own flight (INTERNAL, released at ticketing) and a DUFFEL flight
     * (SUPPLIER_SETTLEMENT, never the partner's). MISMATCH carries a seeded difference: a ledger credit for an item still HELD.
     */
    static void realShapes(Statement s) throws Exception {
        UUID split = UUID.randomUUID();
        item(s, SHAPES, split, "HOTEL", "RELEASED", "2027-01-03T10:00:00Z", "4650.00", "465.00", "41.89", "4143.11");
        item(s, SHAPES, split, "BUS", "RELEASED", "2027-01-03T10:00:00Z", "1800.00", "144.00", "15.00", "1641.00");
        UUID cancelled = item(s, SHAPES, UUID.randomUUID(), "HOTEL", "REFUNDED", "2027-01-04T10:00:00Z", "3000.00", "300.00", "27.03", "2672.97");
        s.execute("INSERT INTO ledger_entries (entry_id, group_id, occurred_at, order_id, order_item_id, account, debit_amount, currency, correlation_id)"
                + " SELECT gen_random_uuid(), gen_random_uuid(), '2027-01-06T10:00:00Z', order_id, order_item_id, 'SUPPLIER_PAYABLE', 2672.97, 'TRY', gen_random_uuid()"
                + " FROM escrow_items WHERE order_item_id = '" + cancelled + "'");
        item(s, SHAPES, UUID.randomUUID(), "CAR", "RELEASED", "2027-01-05T10:00:00Z", "1200.00", "120.00", "10.00", "1070.00");
        s.execute("INSERT INTO payout_ledger (id, group_id, organization_id, entry_type, payable_delta, currency, idempotency_key, reference, created_by, created_at)"
                + " VALUES (gen_random_uuid(), gen_random_uuid(), '" + SHAPES + "', 'ADJUSTMENT_CREDIT', 250.00, 'TRY', 'extra-" + SHAPES + "', 'Ek km', gen_random_uuid(), '2027-01-08T10:00:00Z')");
        item(s, SHAPES, UUID.randomUUID(), "TOUR", "RELEASED", "2027-01-07T10:00:00Z", "1380.00", "138.00", "11.50", "1230.50");
        item(s, SHAPES, UUID.randomUUID(), "FLIGHT", "RELEASED", "2027-01-09T10:00:00Z", "1905.00", "95.25", "0", "1809.75");
        s.execute("INSERT INTO ledger_entries (entry_id, group_id, occurred_at, order_id, order_item_id, account, credit_amount, currency, correlation_id)"
                + " VALUES (gen_random_uuid(), gen_random_uuid(), '2027-01-09T10:00:00Z', gen_random_uuid(), gen_random_uuid(), 'SUPPLIER_SETTLEMENT', 5000.00, 'TRY', gen_random_uuid())");
        item(s, MISMATCH, UUID.randomUUID(), "HOTEL", "HELD", "2027-01-10T10:00:00Z", "1000.00", "100.00", "0", "900.00");
    }

    /** A released item: escrow row and its SUPPLIER_PAYABLE credit (net of commission and withholding). */
    static void item(Statement s, UUID org, String at, String gross, String commission, String withholding, String net) throws Exception {
        item(s, org, UUID.randomUUID(), "CAR", "RELEASED", at, gross, commission, withholding, net);
    }

    static UUID item(Statement s, UUID org, UUID order, String vertical, String status, String at, String gross, String commission,
                     String withholding, String net) throws Exception {
        UUID intent = UUID.randomUUID(), item = UUID.randomUUID();
        s.execute("INSERT INTO payment_intents (id, order_id, customer_id, amount, currency, status, provider, idempotency_key) VALUES ('"
                + intent + "', gen_random_uuid(), gen_random_uuid(), " + gross + ", 'TRY', 'RELEASED', 'TEST', 'k-" + intent + "')");
        BigDecimal supplier = new BigDecimal(gross).subtract(new BigDecimal(commission)).subtract(new BigDecimal(withholding));
        s.execute("INSERT INTO escrow_items (id, payment_intent_id, order_id, order_item_id, vertical, supplier_organization_id, gross_amount,"
                + " charged_amount, commission_rate, commission_amount, supplier_amount, withholding_tax_amount, currency, status, release_trigger,"
                + " held_at, released_at) VALUES (gen_random_uuid(), '" + intent + "', '" + order + "', '" + item + "', '" + vertical + "', '" + org + "', "
                + gross + ", " + gross + ", 0.1, " + commission + ", " + supplier + ", " + withholding + ", 'TRY', '" + status + "', '"
                + ("FLIGHT".equals(vertical) ? "TICKETING" : "REDEMPTION") + "', '" + at + "', " + ("HELD".equals(status) ? "null" : "'" + at + "'") + ")");
        if (net != null) {
            s.execute("INSERT INTO ledger_entries (entry_id, group_id, occurred_at, order_id, order_item_id, account, credit_amount, currency, correlation_id)"
                    + " VALUES (gen_random_uuid(), gen_random_uuid(), '" + at + "', '" + order + "', '" + item + "', 'SUPPLIER_PAYABLE', " + net + ", 'TRY', gen_random_uuid())");
        }
        return item;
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
        assertThat(kaya.balanced()).isNull(); // a closed month: the company's balance is of today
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
    }

    @Test
    void theRunningMonthInRealShapesEqualsWhatTheCompanySeesAndASeededDifferenceTurnsRed() {
        MonthEndService.Statement jan = tx.execute(x -> service.statement(YearMonth.of(2027, 1)));
        assertThat(jan.monthOpen()).isTrue();
        MonthEndService.Row shapes = jan.rows().stream().filter(r -> r.organizationId().equals(SHAPES)).findFirst().orElseThrow();
        // 4.143,11 + 1.641,00 + (2.672,97 - 2.672,97) + 1.070,00 + 250,00 + 1.230,50 + 1.809,75
        assertThat(shapes.closing()).isEqualByComparingTo("10144.36");
        assertThat(shapes.partnerBalance()).isEqualByComparingTo("10144.36");
        assertThat(shapes.balanced()).isTrue();
        assertThat(jan.rows().stream().filter(r -> !r.organizationId().equals(MISMATCH))).allSatisfy(r -> assertThat(r.balanced()).isTrue());
        MonthEndService.Row red = jan.rows().stream().filter(r -> r.organizationId().equals(MISMATCH)).findFirst().orElseThrow();
        assertThat(red.balanced()).isFalse();
        assertThat(red.closing()).isEqualByComparingTo("900.00");
        assertThat(red.partnerBalance()).isEqualByComparingTo("0.00");
        // the DUFFEL settlement is never a partner's money: the companies still add up to the SUPPLIER_PAYABLE ledger
        assertThat(jan.totals()).allSatisfy(t -> assertThat(t.matchesLedger()).isTrue());
    }
}
