package com.waylo.paymentservice.service;

import com.waylo.paymentservice.exception.BadRequestException;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * D136 month end (MONTH-END-CONTRACT.md): read side only, nothing here moves money. One statement row per company and
 * currency for a month (Europe/Istanbul):
 * closing = opening + released - ledgerDebits + adjustments - reservedForPayout, where released and ledgerDebits are the
 * SUPPLIER_PAYABLE ledger rows of the company's items and adjustments / reservations the payout ledger (PAYOUT-CONTRACT 2).
 * Sales, commission and withholding of the items released in the month are shown beside it. The sum of all companies is
 * checked against the whole SUPPLIER_PAYABLE ledger (a ledger row without an escrow item would break it). A constant
 * number of statements, whatever the number of companies.
 */
@Service
public class MonthEndService {

    public static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");
    /** PAYOUT-CONTRACT: a payout is promised within 7 business days. */
    public static final int PROMISED_BUSINESS_DAYS = 7;
    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2);

    private final EntityManager em;
    private final Clock clock;
    private final PayoutBalanceService balances;

    public MonthEndService(EntityManager em, Clock clock, PayoutBalanceService balances) {
        this.em = em;
        this.clock = clock;
        this.balances = balances;
    }

    public record Row(UUID organizationId, String currency, String legalTitle, boolean taxIdMissing,
                      BigDecimal opening, BigDecimal sales, BigDecimal commission, BigDecimal withholding,
                      BigDecimal released, BigDecimal ledgerDebits, BigDecimal adjustments, BigDecimal reservedForPayout,
                      BigDecimal paidOut, BigDecimal closing, BigDecimal toPay, BigDecimal debt, long itemCount,
                      /** running month only: what the company sees on "Kazançlar" (PayoutBalanceService: payable + still in holdback) */
                      BigDecimal partnerBalance,
                      /** running month only: closing equals partnerBalance; null for a closed month (the balance is of today) */
                      Boolean balanced,
                      /** D136 2/3: released in the month but not the company's sale: cancelled into an open ticket (not in sales) */
                      BigDecimal cancelledSales,
                      /** D136 1: ticketed DUFFEL items, airline money via SUPPLIER_SETTLEMENT (not in sales, never payable) */
                      BigDecimal airlineSettled,
                      /** D136 2: discount Waylo paid on the company's sales (sales are the price the company's share is computed on) */
                      BigDecimal wayloDiscount,
                      /** D136 3: part of ledgerDebits the payment provider transferred to the company itself (iyzico sub-merchant) */
                      BigDecimal providerTransferred,
                      /** D136 2: sales - commission - withholding = released, to the kuruş */
                      boolean salesAddUp) {
        Row withPartner(BigDecimal partner) {
            return new Row(organizationId, currency, legalTitle, taxIdMissing, opening, sales, commission, withholding, released, ledgerDebits,
                    adjustments, reservedForPayout, paidOut, closing, toPay, debt, itemCount, partner, closing.compareTo(partner) == 0,
                    cancelledSales, airlineSettled, wayloDiscount, providerTransferred, salesAddUp);
        }
    }

    public record Total(String currency, BigDecimal opening, BigDecimal released, BigDecimal closing, BigDecimal ledger,
                        boolean matchesLedger,
                        /** D145 follow-up: "Bölüşmede bekleyen" at the end of the month, customer money of open splits, no company's */
                        BigDecimal splitPending) {}

    public record Statement(String month, boolean monthOpen, Instant from, Instant to, List<Row> rows, List<Total> totals) {}

    public record ItemLine(UUID orderId, UUID orderItemId, String vertical, String currency, Instant releasedAt,
                           BigDecimal sales, BigDecimal commission, BigDecimal withholding, BigDecimal net, String status,
                           /** D136: settlement reason (CANCEL_OPEN_TICKET, TICKETING, NO_SHOW, ...) so a line says why it is not income */
                           String settlementReason) {}

    public record PayoutLine(Instant at, String type, String currency, BigDecimal delta, String reference) {}

    public record Detail(String month, UUID organizationId, List<ItemLine> items, List<PayoutLine> payoutLedger) {}

    public record Waiting(UUID organizationId, String currency, String legalTitle, BigDecimal releasedOpen,
                          LocalDate since, int businessDaysGone, boolean late, String bankAccountStatus,
                          String payoutProfileStatus, String openRequestStatus) {}

    public static YearMonth month(String value) {
        try {
            return YearMonth.parse(value);
        } catch (RuntimeException e) {
            throw new BadRequestException("VALIDATION_ERROR", "month must be YYYY-MM");
        }
    }

    private static Instant startOf(YearMonth m) { return m.atDay(1).atStartOfDay(ISTANBUL).toInstant(); }

    private record Key(UUID org, String currency) {
        Key { currency = currency == null ? null : currency.trim(); }
    }

    private static BigDecimal dec(Object o) { return o == null ? ZERO : new BigDecimal(o.toString()).setScale(2, RoundingMode.HALF_UP); }
    private static UUID uuid(Object o) { return o == null ? null : (o instanceof UUID u ? u : UUID.fromString(o.toString())); }
    private static Instant instant(Object o) {
        if (o == null) return null;
        if (o instanceof Instant i) return i;
        if (o instanceof Timestamp t) return t.toInstant();
        if (o instanceof java.time.OffsetDateTime d) return d.toInstant();
        return Instant.parse(o.toString());
    }

    @SuppressWarnings("unchecked")
    private List<Object[]> rows(String sql, Map<String, Object> params) {
        var q = em.createNativeQuery(sql);
        params.forEach(q::setParameter);
        return q.getResultList();
    }

    @Transactional(readOnly = true)
    public Statement statement(YearMonth month) {
        Instant from = startOf(month);
        Instant to = startOf(month.plusMonths(1));
        Instant now = clock.instant();
        Map<String, Object> p = Map.of("f", Timestamp.from(from), "t", Timestamp.from(to));

        Map<Key, BigDecimal[]> ledger = new HashMap<>(); // before, credits in month, debits in month, up to end
        for (Object[] r : rows("select e.supplier_organization_id, l.currency,"
                + " coalesce(sum(case when l.occurred_at < :f then l.credit_amount - l.debit_amount end), 0),"
                + " coalesce(sum(case when l.occurred_at >= :f then l.credit_amount end), 0),"
                + " coalesce(sum(case when l.occurred_at >= :f then l.debit_amount end), 0),"
                // the provider's own transfer to the sub-merchant: SUPPLIER_PAYABLE -> SUPPLIER_PAID in one entry (IYZICO-CONTRACT 4.2)
                + " coalesce(sum(case when l.occurred_at >= :f and exists (select 1 from ledger_entries x where x.group_id = l.group_id"
                + " and x.account = 'SUPPLIER_PAID') then l.debit_amount end), 0)"
                + " from ledger_entries l join escrow_items e on e.order_item_id = l.order_item_id"
                + " where l.account = 'SUPPLIER_PAYABLE' and l.occurred_at < :t group by 1, 2", p)) {
            ledger.put(new Key(uuid(r[0]), (String) r[1]), new BigDecimal[] {dec(r[2]), dec(r[3]), dec(r[4]), dec(r[5])});
        }
        Map<String, BigDecimal> wholeLedger = new HashMap<>();
        for (Object[] r : rows("select l.currency, coalesce(sum(l.credit_amount - l.debit_amount), 0) from ledger_entries l"
                + " where l.account = 'SUPPLIER_PAYABLE' and l.occurred_at < :t group by 1", Map.of("t", Timestamp.from(to)))) {
            wholeLedger.put(((String) r[0]).trim(), dec(r[1]));
        }
        Map<String, BigDecimal> splitPending = new HashMap<>();
        for (Object[] r : rows("select l.currency, coalesce(sum(l.credit_amount - l.debit_amount), 0) from ledger_entries l"
                + " where l.account = 'SPLIT_SHARE_PENDING' and l.occurred_at < :t group by 1", Map.of("t", Timestamp.from(to)))) {
            splitPending.put(((String) r[0]).trim(), dec(r[1]));
        }
        Map<Key, BigDecimal[]> payout = new HashMap<>(); // before, adjustments in month, reserve net in month
        for (Object[] r : rows("select l.organization_id, l.currency,"
                + " coalesce(sum(case when l.created_at < :f then l.payable_delta end), 0),"
                + " coalesce(sum(case when l.created_at >= :f and l.entry_type in ('ADJUSTMENT_DEBIT','ADJUSTMENT_CREDIT') then l.payable_delta end), 0),"
                + " coalesce(sum(case when l.created_at >= :f and l.entry_type in ('RESERVE','RESERVE_RELEASE') then l.payable_delta end), 0)"
                + " from payout_ledger l where l.created_at < :t group by 1, 2", p)) {
            payout.put(new Key(uuid(r[0]), (String) r[1]), new BigDecimal[] {dec(r[2]), dec(r[3]), dec(r[4])});
        }
        Map<Key, Object[]> sales = new HashMap<>();
        // D136 2/3 (Okan 01.01.2027): sales are only the company's own sales, at the price its share is computed on (gross, or
        // charged when the company funded the discount), so sales - commission - withholding = released. Open-ticket and
        // items (the company got nothing) and ticketed DUFFEL items (airline money) are shown apart, never as income. A sale
        // refunded after its release stays in (it was released, withholding as booked then); its debit is in "düşülen".
        String income = "(coalesce(e.settlement_reason, '') not in ('CANCEL_OPEN_TICKET', 'TICKETING'))";
        for (Object[] r : rows("select e.supplier_organization_id, e.currency,"
                + " coalesce(sum(case when " + income + " then case when e.discount_funded_by = 'PARTNER' then e.charged_amount else e.gross_amount end end), 0),"
                + " coalesce(sum(case when " + income + " then e.commission_amount end), 0),"
                + " coalesce(sum(case when " + income + " then e.withholding_tax_amount end), 0), count(*),"
                + " coalesce(sum(case when e.settlement_reason = 'CANCEL_OPEN_TICKET' then coalesce(e.charged_amount, e.gross_amount) end), 0),"
                + " coalesce(sum(case when e.settlement_reason = 'TICKETING' then coalesce(e.charged_amount, e.gross_amount) end), 0),"
                + " coalesce(sum(case when " + income + " and coalesce(e.discount_funded_by, '') <> 'PARTNER' then e.gross_amount - coalesce(e.charged_amount, e.gross_amount) end), 0)"
                + " from escrow_items e where e.released_at >= :f and e.released_at < :t group by 1, 2", p)) {
            sales.put(new Key(uuid(r[0]), (String) r[1]), r);
        }
        Map<Key, BigDecimal> paid = new HashMap<>();
        for (Object[] r : rows("select organization_id, currency, coalesce(sum(amount), 0) from partner_payouts"
                + " where status = 'PAID' and paid_at >= :f and paid_at < :t group by 1, 2", p)) {
            paid.put(new Key(uuid(r[0]), (String) r[1]), dec(r[2]));
        }
        java.util.TreeSet<Key> keys = new java.util.TreeSet<>(Comparator.comparing((Key k) -> k.org().toString()).thenComparing(Key::currency));
        keys.addAll(ledger.keySet());
        keys.addAll(payout.keySet());
        keys.addAll(sales.keySet());
        Map<UUID, Object[]> profiles = profiles(keys.stream().map(Key::org).distinct().toList());

        List<Row> out = new ArrayList<>();
        for (Key k : keys) {
            BigDecimal[] l = ledger.getOrDefault(k, new BigDecimal[] {ZERO, ZERO, ZERO, ZERO});
            BigDecimal[] d = payout.getOrDefault(k, new BigDecimal[] {ZERO, ZERO, ZERO});
            Object[] s = sales.get(k);
            BigDecimal opening = l[0].add(d[0]);
            BigDecimal adjustments = d[1];
            BigDecimal reserved = d[2].negate();
            BigDecimal closing = opening.add(l[1]).subtract(l[2]).add(adjustments).subtract(reserved);
            Object[] prof = profiles.get(k.org());
            String title = prof == null ? null : (String) prof[1];
            boolean taxMissing = prof == null || title == null || title.isBlank() || (prof[2] == null && prof[3] == null);
            BigDecimal salesV = s == null ? ZERO : dec(s[2]), commissionV = s == null ? ZERO : dec(s[3]), withholdingV = s == null ? ZERO : dec(s[4]);
            out.add(new Row(k.org(), k.currency(), title, taxMissing, opening, salesV, commissionV, withholdingV, l[1], l[2], adjustments, reserved,
                    paid.getOrDefault(k, ZERO), closing, closing.signum() > 0 ? closing : ZERO, closing.signum() < 0 ? closing.negate() : ZERO,
                    s == null ? 0 : ((Number) s[5]).longValue(), null, null,
                    s == null ? ZERO : dec(s[6]), s == null ? ZERO : dec(s[7]), s == null ? ZERO : dec(s[8]), l[3],
                    salesV.subtract(commissionV).subtract(withholdingV).compareTo(l[1]) == 0));
        }
        boolean running = !now.isBefore(from) && now.isBefore(to);
        if (running) out = withPartnerBalance(out, now);
        out.sort(Comparator.comparing((Row r) -> r.legalTitle() == null ? "\uFFFF" : r.legalTitle()).thenComparing(Row::currency));

        Map<String, BigDecimal[]> t = new LinkedHashMap<>();
        for (Row r : out) {
            BigDecimal[] a = t.computeIfAbsent(r.currency(), c -> new BigDecimal[] {ZERO, ZERO, ZERO});
            a[0] = a[0].add(r.opening()); a[1] = a[1].add(r.released()); a[2] = a[2].add(r.closing());
        }
        List<Total> totals = new ArrayList<>();
        for (Map.Entry<String, BigDecimal[]> e : t.entrySet()) {
            // the ledger side of the closing: SUPPLIER_PAYABLE of all items; the payout ledger part is the same rows on both sides
            BigDecimal payoutPart = out.stream().filter(r -> r.currency().equals(e.getKey()))
                    .map(r -> r.closing().subtract(ledgerPart(ledger, r))).reduce(ZERO, BigDecimal::add);
            BigDecimal whole = wholeLedger.getOrDefault(e.getKey(), ZERO).add(payoutPart);
            totals.add(new Total(e.getKey(), e.getValue()[0], e.getValue()[1], e.getValue()[2], whole, whole.compareTo(e.getValue()[2]) == 0,
                    splitPending.getOrDefault(e.getKey(), ZERO)));
        }
        return new Statement(month.toString(), to.isAfter(now), from, to, out, totals);
    }

    /**
     * Running month: the closing of each company against the balance the company itself sees (PayoutBalanceService, the
     * code of "Kazançlar" and of payouts, not a copy): payableRaw (eligible + payout ledger) + released still in holdback.
     * A difference marks the row red with both amounts. One balance read per company (not constant; only this month).
     */
    private List<Row> withPartnerBalance(List<Row> rows, Instant now) {
        Map<UUID, Map<String, PayoutBalanceService.Raw>> raw = new HashMap<>();
        List<Row> out = new ArrayList<>();
        for (Row r : rows) {
            PayoutBalanceService.Raw b = raw.computeIfAbsent(r.organizationId(), o -> balances.rawAll(o, now)).get(r.currency());
            BigDecimal partner = b == null ? ZERO : b.payableRaw().add(b.inHoldback()).setScale(2, RoundingMode.HALF_UP);
            out.add(r.withPartner(partner));
        }
        return out;
    }

    private static BigDecimal ledgerPart(Map<Key, BigDecimal[]> ledger, Row r) {
        BigDecimal[] l = ledger.get(new Key(r.organizationId(), r.currency()));
        return l == null ? ZERO : l[0].add(l[1]).subtract(l[2]);
    }

    /** [organization_id, legal_title, tax ciphertext, identity ciphertext, status] in one statement. */
    private Map<UUID, Object[]> profiles(List<UUID> orgs) {
        Map<UUID, Object[]> map = new HashMap<>();
        if (orgs.isEmpty()) return map;
        for (Object[] r : rows("select organization_id, legal_title, tax_number_ciphertext, identity_ciphertext, status"
                + " from payout_profiles where organization_id in (:ids)", Map.of("ids", orgs))) {
            map.put(uuid(r[0]), r);
        }
        return map;
    }

    /** One company's month by item and by payout ledger row, in time order. */
    @Transactional(readOnly = true)
    public Detail detail(YearMonth month, UUID organizationId) {
        Instant from = startOf(month);
        Instant to = startOf(month.plusMonths(1));
        Map<String, Object> p = Map.of("f", Timestamp.from(from), "t", Timestamp.from(to), "o", organizationId);
        List<ItemLine> items = new ArrayList<>();
        for (Object[] r : rows("select order_id, order_item_id, vertical, currency, released_at,"
                + " case when discount_funded_by = 'PARTNER' then charged_amount else gross_amount end,"
                + " commission_amount, coalesce(withholding_tax_amount, 0), supplier_amount, status, settlement_reason"
                + " from escrow_items where supplier_organization_id = :o and released_at >= :f and released_at < :t order by released_at, order_item_id", p)) {
            items.add(new ItemLine(uuid(r[0]), uuid(r[1]), (String) r[2], (String) r[3], instant(r[4]), dec(r[5]), dec(r[6]), dec(r[7]), dec(r[8]), (String) r[9], (String) r[10]));
        }
        List<PayoutLine> ledger = new ArrayList<>();
        for (Object[] r : rows("select created_at, entry_type, currency, payable_delta, reference from payout_ledger"
                + " where organization_id = :o and created_at >= :f and created_at < :t and payable_delta <> 0 order by created_at, id", p)) {
            ledger.add(new PayoutLine(instant(r[0]), (String) r[1], ((String) r[2]).trim(), dec(r[3]), (String) r[4]));
        }
        return new Detail(month.toString(), organizationId, items, ledger);
    }

    /**
     * D136 2: every company with released money still owed, whether or not it asked. "since" is the release of the oldest
     * credit still unpaid (newest credits are counted first up to the open amount). Nothing is paid automatically.
     */
    @Transactional(readOnly = true)
    public List<Waiting> waiting() {
        Instant now = clock.instant();
        YearMonth current = YearMonth.from(now.atZone(ISTANBUL));
        List<Row> open = statement(current).rows().stream().filter(r -> r.toPay().signum() > 0).toList();
        if (open.isEmpty()) return List.of();
        List<UUID> orgs = open.stream().map(Row::organizationId).distinct().toList();
        Map<String, Object> p = Map.of("ids", orgs);
        Map<Key, List<Object[]>> credits = new HashMap<>();
        for (Object[] r : rows("select e.supplier_organization_id, l.currency, l.occurred_at, l.credit_amount from ledger_entries l"
                + " join escrow_items e on e.order_item_id = l.order_item_id where l.account = 'SUPPLIER_PAYABLE' and l.credit_amount > 0"
                + " and e.supplier_organization_id in (:ids) order by l.occurred_at desc", p)) {
            credits.computeIfAbsent(new Key(uuid(r[0]), (String) r[1]), x -> new ArrayList<>()).add(r);
        }
        Map<UUID, String> bank = new HashMap<>();
        for (Object[] r : rows("select organization_id, status from partner_bank_accounts where organization_id in (:ids)", p)) bank.put(uuid(r[0]), (String) r[1]);
        Map<Key, String> requests = new HashMap<>();
        for (Object[] r : rows("select organization_id, currency, status from partner_payouts where organization_id in (:ids)"
                + " and status in ('REQUESTED','APPROVED','PROCESSING')", p)) requests.put(new Key(uuid(r[0]), (String) r[1]), (String) r[2]);
        Map<UUID, Object[]> profiles = profiles(orgs);
        LocalDate today = now.atZone(ISTANBUL).toLocalDate();
        List<Waiting> out = new ArrayList<>();
        for (Row r : open) {
            Key k = new Key(r.organizationId(), r.currency());
            LocalDate since = sinceOf(credits.getOrDefault(k, List.of()), r.toPay());
            int gone = since == null ? 0 : businessDaysBetween(since, today);
            Object[] prof = profiles.get(r.organizationId());
            out.add(new Waiting(r.organizationId(), r.currency(), r.legalTitle(), r.toPay(), since, gone, gone > PROMISED_BUSINESS_DAYS,
                    bank.get(r.organizationId()), prof == null ? null : (String) prof[4], requests.get(k)));
        }
        out.sort(Comparator.comparing((Waiting w) -> w.since() == null ? LocalDate.MAX : w.since()).thenComparing(w -> w.organizationId().toString()));
        return out;
    }

    /** Newest credits first until they cover the open amount: the date of the last one counted. */
    static LocalDate sinceOf(List<Object[]> creditsNewestFirst, BigDecimal open) {
        BigDecimal acc = ZERO;
        LocalDate since = null;
        for (Object[] c : creditsNewestFirst) {
            acc = acc.add(dec(c[3]));
            since = instant(c[2]).atZone(ISTANBUL).toLocalDate();
            if (acc.compareTo(open) >= 0) break;
        }
        return since;
    }

    /** Monday to Friday after `from` up to and including `to` (public holidays are not known to this service). */
    public static int businessDaysBetween(LocalDate from, LocalDate to) {
        int n = 0;
        for (LocalDate d = from.plusDays(1); !d.isAfter(to); d = d.plusDays(1)) {
            if (d.getDayOfWeek() != DayOfWeek.SATURDAY && d.getDayOfWeek() != DayOfWeek.SUNDAY) n++;
        }
        return n;
    }

    /** UTF-8 with BOM, ';' and decimal comma (Excel tr-TR); typed texts are formula safe (WithholdingTaxService.cell). */
    public static byte[] csv(Statement s) {
        StringBuilder sb = new StringBuilder("\uFEFF");
        sb.append("Ay;Unvan;Firma kimliği;Para birimi;Açılış;Satış;Komisyon;Stopaj;Serbest kalan hakediş;Hesaptan düşülen;Düzeltme;"
                + "Ödemeye ayrılan;Ödenen;Kapanış;Ödenecek;Borç;Kalem;Eksik vergi bilgisi;"
                + "İptal, açık bilet (satışa dahil değil);Havayoluna ödenecek (satışa dahil değil);Waylo indirimi (satışa dahil);"
                + "Ödeme kuruluşunun firmaya aktardığı (düşülene dahil)\r\n");
        for (Row r : s.rows()) {
            sb.append(s.month()).append(';').append(WithholdingTaxService.cell(r.legalTitle())).append(';').append(r.organizationId()).append(';')
                    .append(r.currency());
            for (BigDecimal v : List.of(r.opening(), r.sales(), r.commission(), r.withholding(), r.released(), r.ledgerDebits(), r.adjustments(),
                    r.reservedForPayout(), r.paidOut(), r.closing(), r.toPay(), r.debt())) {
                sb.append(';').append(WithholdingTaxService.decimal(v));
            }
            sb.append(';').append(r.itemCount()).append(';').append(r.taxIdMissing() ? "evet" : "");
            for (BigDecimal v : List.of(r.cancelledSales(), r.airlineSettled(), r.wayloDiscount(), r.providerTransferred())) {
                sb.append(';').append(WithholdingTaxService.decimal(v));
            }
            sb.append("\r\n");
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }
}
