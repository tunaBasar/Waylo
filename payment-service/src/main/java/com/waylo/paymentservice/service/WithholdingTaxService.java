package com.waylo.paymentservice.service;

import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.PayoutProfile;
import com.waylo.paymentservice.exception.BadRequestException;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import com.waylo.paymentservice.repository.PayoutProfileRepository;
import com.waylo.paymentservice.repository.WithholdingTaxRateRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * E-ticaret stopajı (IYZICO-CONTRACT.md 9 and 9.1, D97/D99). Who is withheld: everyone with a base except Waylo's own
 * organisations (platform-organization-ids plus withholding.excluded-organization-ids) and payout profiles marked EXEMPT.
 * Amount = round(rate x base, 2, HALF_UP) with the rate in force on the capture day (Europe/Istanbul). The monthly report
 * groups items by their release month; the full VKN/TCKN appears only in the report, never in a log.
 */
@Service
public class WithholdingTaxService {

    public static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");

    /** Snapshot for one escrow item; amount 0 and rate null when nothing is withheld. */
    public record Withholding(BigDecimal base, BigDecimal rate, BigDecimal amount) {
        public static Withholding none(BigDecimal base) { return new Withholding(base, null, BigDecimal.ZERO.setScale(2)); }
    }

    public record Row(UUID organizationId, String legalTitle, String taxIdType, String taxId, long itemCount,
                      BigDecimal base, BigDecimal withheld) {}

    public record Report(String month, LocalDate dueDate, BigDecimal totalBase, BigDecimal totalWithheld, List<Row> rows) {}

    private final WithholdingTaxRateRepository rates;
    private final PayoutProfileRepository profiles;
    private final EscrowItemRepository escrows;
    private final IbanCrypto crypto;
    private final Set<UUID> excluded;

    public WithholdingTaxService(WithholdingTaxRateRepository rates, PayoutProfileRepository profiles,
                                 EscrowItemRepository escrows, IbanCrypto crypto,
                                 @Value("${waylo.payments.platform-organization-ids:}") String platformOrganizationIds,
                                 @Value("${waylo.payments.withholding.excluded-organization-ids:}") String excludedOrganizationIds) {
        this.rates = rates;
        this.profiles = profiles;
        this.escrows = escrows;
        this.crypto = crypto;
        this.excluded = ids(platformOrganizationIds + "," + excludedOrganizationIds);
    }

    static Set<UUID> ids(String csv) {
        return Arrays.stream(csv == null ? new String[0] : csv.split(","))
                .map(String::trim).filter(s -> !s.isEmpty())
                .map(s -> {
                    try {
                        return UUID.fromString(s);
                    } catch (IllegalArgumentException e) {
                        return null;
                    }
                })
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.toUnmodifiableSet());
    }

    /** round(rate x base, 2, HALF_UP). */
    public static BigDecimal amount(BigDecimal base, BigDecimal rate) {
        if (base == null || rate == null || base.signum() <= 0) return BigDecimal.ZERO.setScale(2);
        return base.multiply(rate).setScale(2, RoundingMode.HALF_UP);
    }

    public boolean withheld(UUID organizationId) {
        if (organizationId == null || excluded.contains(organizationId)) return false;
        return profiles.findByOrganizationId(organizationId)
                .map(p -> p.getWithholdingStatus() != PayoutProfile.Withholding.EXEMPT)
                .orElse(true);
    }

    /** Capture-time decision for one item; a null base (FLIGHT) is never withheld. */
    @Transactional(readOnly = true)
    public Withholding decide(UUID organizationId, BigDecimal base, Instant at) {
        if (base == null) return Withholding.none(null);
        BigDecimal b = base.setScale(2, RoundingMode.HALF_UP);
        if (!withheld(organizationId)) return Withholding.none(b);
        Optional<BigDecimal> rate = rates.findFirstByValidFromLessThanEqualOrderByValidFromDesc(at.atZone(ISTANBUL).toLocalDate())
                .map(r -> r.getRate());
        if (rate.isEmpty()) return Withholding.none(b);
        return new Withholding(b, rate.get(), amount(b, rate.get()));
    }

    /** Release-month refund: true when the reversal is still allowed (same Istanbul calendar month, not reversed yet). */
    public static boolean reversible(EscrowItem item, Instant refundAt) {
        if (item.getWithholdingTaxAmount() == null || item.getWithholdingTaxAmount().signum() <= 0) return false;
        if (item.getReleasedAt() == null || item.getWithholdingReversedAt() != null) return false;
        return YearMonth.from(item.getReleasedAt().atZone(ISTANBUL)).equals(YearMonth.from(refundAt.atZone(ISTANBUL)));
    }

    public static YearMonth month(String value) {
        try {
            return YearMonth.parse(value);
        } catch (DateTimeParseException | NullPointerException e) {
            throw new BadRequestException("VALIDATION_ERROR", "month must be YYYY-MM");
        }
    }

    @Transactional(readOnly = true)
    public Report report(YearMonth month) {
        Instant from = month.atDay(1).atStartOfDay(ISTANBUL).toInstant();
        Instant to = month.plusMonths(1).atDay(1).atStartOfDay(ISTANBUL).toInstant();
        Map<UUID, List<EscrowItem>> byOrg = new LinkedHashMap<>();
        for (EscrowItem e : escrows.findWithheldReleasedBetween(from, to)) {
            byOrg.computeIfAbsent(e.getSupplierOrganizationId(), k -> new ArrayList<>()).add(e);
        }
        List<Row> rows = new ArrayList<>();
        for (Map.Entry<UUID, List<EscrowItem>> en : byOrg.entrySet()) {
            BigDecimal base = sum(en.getValue().stream().map(EscrowItem::getWithholdingBase).toList());
            BigDecimal withheld = sum(en.getValue().stream().map(EscrowItem::getWithholdingTaxAmount).toList());
            PayoutProfile p = profiles.findByOrganizationId(en.getKey()).orElse(null);
            String type = null;
            String id = null;
            if (p != null && p.getTaxNumberCiphertext() != null) {
                type = "VKN";
                id = crypto.decrypt(p.getTaxNumberCiphertext());
            } else if (p != null && p.getIdentityCiphertext() != null) {
                type = "TCKN";
                id = crypto.decrypt(p.getIdentityCiphertext());
            }
            rows.add(new Row(en.getKey(), p == null ? null : p.getLegalTitle(), type, id, en.getValue().size(), base, withheld));
        }
        rows.sort(Comparator.comparing(r -> r.legalTitle() == null ? "" : r.legalTitle()));
        return new Report(month.toString(), month.plusMonths(1).atDay(26),
                sum(rows.stream().map(Row::base).toList()), sum(rows.stream().map(Row::withheld).toList()), rows);
    }

    /** UTF-8 with BOM, ';' separated, decimal comma: Unvan;VKN/TCKN;Matrah;Stopaj;Kalem sayısı. */
    public static byte[] csv(Report r) {
        StringBuilder sb = new StringBuilder("\uFEFF");
        sb.append("Unvan;VKN/TCKN;Matrah;Stopaj;Kalem sayısı\r\n");
        for (Row row : r.rows()) {
            sb.append(cell(row.legalTitle())).append(';')
                    .append(cell(row.taxId())).append(';')
                    .append(decimal(row.base())).append(';')
                    .append(decimal(row.withheld())).append(';')
                    .append(row.itemCount()).append("\r\n");
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    static String decimal(BigDecimal v) {
        return (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_UP).toPlainString().replace('.', ',');
    }

    static String cell(String v) {
        if (v == null) return "";
        // a legal title is typed by the partner: a leading = + - @ (or tab/CR) would run as a formula in Excel
        if (!v.isEmpty() && "=+-@\t\r".indexOf(v.charAt(0)) >= 0) v = "'" + v;
        if (v.contains(";") || v.contains("\"") || v.contains("\n") || v.contains("\r")) {
            return "\"" + v.replace("\"", "\"\"") + "\"";
        }
        return v;
    }

    private static BigDecimal sum(List<BigDecimal> values) {
        return values.stream().filter(java.util.Objects::nonNull).reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
    }
}
