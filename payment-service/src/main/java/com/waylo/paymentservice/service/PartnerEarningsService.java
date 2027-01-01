package com.waylo.paymentservice.service;

import com.waylo.paymentservice.client.AuthAccessClient;
import com.waylo.paymentservice.client.OrderClient;
import com.waylo.paymentservice.dto.HotelEarningsResponse;
import com.waylo.paymentservice.domain.EscrowItem;
import com.waylo.paymentservice.domain.EscrowStatus;
import com.waylo.paymentservice.dto.PartnerEarningsResponse;
import com.waylo.paymentservice.exception.AccessDeniedException;
import com.waylo.paymentservice.exception.AuthenticationRequiredException;
import com.waylo.paymentservice.repository.EscrowItemRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Set;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

@Service
public class PartnerEarningsService {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(PartnerEarningsService.class);

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2);
    static final int DEFAULT_DAYS = 90;
    static final int MAX_DAYS = 366;

    private final EscrowItemRepository escrowRepository;
    private final AuthAccessClient authAccessClient;
    private final ItemHotels itemHotels;

    public PartnerEarningsService(EscrowItemRepository escrowRepository, AuthAccessClient authAccessClient, ItemHotels itemHotels) {
        this.escrowRepository = escrowRepository;
        this.authAccessClient = authAccessClient;
        this.itemHotels = itemHotels;
    }

    /** from/to are inclusive UTC dates on the time the amount was first held. Fails closed (503 via FeignException) if auth is down. */
    @Transactional(readOnly = true)
    public PartnerEarningsResponse earnings(UUID userId, UUID organizationId, LocalDate from, LocalDate to) {
        return earnings(userId, organizationId, from, to, null);
    }

    /**
     * hotelId (D150): only the rows of that hotel, totals of those rows. The hotel name of each row comes from package-booking;
     * without a filter an outage there leaves the names empty (the money rows are still right), with a filter it is a 503.
     */
    @Transactional(readOnly = true)
    public PartnerEarningsResponse earnings(UUID userId, UUID organizationId, LocalDate from, LocalDate to, UUID hotelId) {
        requireWide(userId, organizationId);
        List<EscrowItem> items = rowsOf(organizationId, from, to);
        Map<UUID, OrderClient.ItemHotelDto> hotels;
        if (hotelId != null) {
            hotels = itemHotels.of(items.stream().map(EscrowItem::getOrderItemId).toList());
            items = items.stream().filter(e -> hotelId.equals(hotelOf(hotels, e))).toList();
        } else {
            Map<UUID, OrderClient.ItemHotelDto> h;
            try {
                h = itemHotels.of(items.stream().map(EscrowItem::getOrderItemId).toList());
            } catch (RuntimeException e) {
                log.warn("hotel names of earnings rows not available: {}", e.toString());
                h = Map.of();
            }
            hotels = h;
        }

        List<PartnerEarningsResponse.Row> rows = items.stream().map(e -> {
            OrderClient.ItemHotelDto h = hotels.get(e.getOrderItemId());
            return new PartnerEarningsResponse.Row(
                e.getOrderItemId(), e.getVertical(), e.getGrossAmount(), e.getCommissionAmount(), e.getSupplierAmount(),
                e.getStatus(), e.getHeldAt(), e.getReleasedAt(), e.getProviderSettledAmount(), e.getWayloPayableAmount(), effectiveWithholding(e),
                e.getCommissionRate(), e.getOrderId(), h == null ? null : h.hotelId(), h == null ? null : h.hotelName());
        }).toList();
        Map<String, List<EscrowItem>> byCurrency = new TreeMap<>();
        for (EscrowItem e : items) byCurrency.computeIfAbsent(e.getCurrency().trim(), k -> new ArrayList<>()).add(e);
        List<PartnerEarningsResponse.CurrencyTotals> totals = byCurrency.entrySet().stream()
                .map(en -> new PartnerEarningsResponse.CurrencyTotals(en.getKey(), sum(en.getValue(), EscrowStatus.HELD),
                        sum(en.getValue(), EscrowStatus.RELEASED), sum(en.getValue(), EscrowStatus.REFUNDED),
                        withheld(en.getValue()))).toList();
        if (byCurrency.size() > 1) return new PartnerEarningsResponse(null, null, totals, rows);
        PartnerEarningsResponse.CurrencyTotals only = totals.isEmpty() ? null : totals.get(0);
        return new PartnerEarningsResponse(only == null ? "TRY" : only.currency(),
                new PartnerEarningsResponse.Totals(only == null ? ZERO : only.held(), only == null ? ZERO : only.released(),
                        only == null ? ZERO : only.refunded()), totals, rows);
    }

    /**
     * D150 "Otel otel": the month as Kazançlar shows it with from = first and to = last day, added up per hotel. An
     * organization-wide caller (owner) sees every hotel and the company total; a HOTEL_OWNER / HOTEL_MANAGER only the rows of
     * his hotels (D148 hotelIds), never balance, payouts or bank account. HOTEL_STAFF has no FINANCE_READ (403).
     */
    @Transactional(readOnly = true)
    public HotelEarningsResponse byHotel(UUID userId, UUID organizationId, YearMonth month) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        AuthAccessClient.AccessDecision decision = authAccessClient.check(userId, organizationId, "FINANCE_READ");
        if (decision == null || !decision.allowed()) {
            throw new AccessDeniedException("Not allowed to view earnings of this organization");
        }
        boolean wide = decision.organizationWide();
        Set<UUID> mine = wide || decision.hotelIds() == null ? Set.of() : new HashSet<>(decision.hotelIds());
        if (!wide && mine.isEmpty()) throw new AccessDeniedException("HOTEL_SCOPED", "Bu işletmede size verilmiş bir otel yok.");

        LocalDate from = month.atDay(1);
        LocalDate to = month.atEndOfMonth();
        List<EscrowItem> items = rowsOf(organizationId, from, to);
        Map<UUID, OrderClient.ItemHotelDto> hotels = itemHotels.of(items.stream().map(EscrowItem::getOrderItemId).toList());

        record Key(UUID hotel, String currency) {}
        Map<Key, List<EscrowItem>> groups = new LinkedHashMap<>();
        Map<UUID, String> names = new HashMap<>();
        for (EscrowItem e : items) {
            UUID hotel = hotelOf(hotels, e);
            if (!wide && (hotel == null || !mine.contains(hotel))) continue;
            OrderClient.ItemHotelDto h = hotels.get(e.getOrderItemId());
            if (hotel != null && h.hotelName() != null) names.putIfAbsent(hotel, h.hotelName());
            groups.computeIfAbsent(new Key(hotel, e.getCurrency().trim()), k -> new ArrayList<>()).add(e);
        }
        List<HotelEarningsResponse.Row> rows = groups.entrySet().stream()
                .map(en -> row(en.getKey().hotel(), en.getKey().hotel() == null ? null : names.get(en.getKey().hotel()),
                        en.getKey().currency(), en.getValue(), hotels))
                .sorted(Comparator.comparing(HotelEarningsResponse.Row::currency)
                        .thenComparing(r -> r.hotelId() == null ? 1 : 0)
                        .thenComparing(r -> r.hotelName() == null ? "" : r.hotelName(), String.CASE_INSENSITIVE_ORDER))
                .toList();
        Map<String, List<EscrowItem>> byCurrency = new TreeMap<>();
        groups.forEach((k, v) -> byCurrency.computeIfAbsent(k.currency(), c -> new ArrayList<>()).addAll(v));
        List<HotelEarningsResponse.Row> totals = byCurrency.entrySet().stream()
                .map(en -> row(null, null, en.getKey(), en.getValue(), hotels)).toList();
        return new HotelEarningsResponse(month.toString(), from.toString(), to.toString(), wide, rows, totals);
    }

    /** CSV of {@link #byHotel} for Excel: semicolon, comma decimals, UTF-8 BOM, the total row last per currency. */
    public static String csv(HotelEarningsResponse r) {
        StringBuilder sb = new StringBuilder("\uFEFF");
        sb.append("Ay;Otel;Para birimi;Kalem;Satılan gece;Brüt satış;Komisyon;Stopaj;Net (işletmeye);İade edilen\r\n");
        for (HotelEarningsResponse.Row t : r.totals()) {
            for (HotelEarningsResponse.Row x : r.rows()) {
                if (x.currency().equals(t.currency())) csvLine(sb, r.month(), x.hotelId() == null ? "Otel bilgisi yok" : x.hotelName(), x);
            }
            csvLine(sb, r.month(), r.allHotels() ? "Toplam" : "Toplam (otelleriniz)", t);
        }
        return sb.toString();
    }

    private static void csvLine(StringBuilder sb, String month, String hotel, HotelEarningsResponse.Row x) {
        sb.append(month).append(';').append(cell(hotel)).append(';').append(x.currency()).append(';').append(x.items()).append(';')
                .append(x.nights()).append(';').append(num(x.gross())).append(';').append(num(x.commission())).append(';')
                .append(num(x.withholding())).append(';').append(num(x.net())).append(';').append(num(x.refunded())).append("\r\n");
    }

    private static String num(BigDecimal v) { return v.setScale(2).toPlainString().replace('.', ','); }

    private static String cell(String v) {
        if (v == null) return "";
        String s = v;
        if (!s.isEmpty() && "=+-@\t\r".indexOf(s.charAt(0)) >= 0) s = "'" + s; // formula injection
        return s.contains(";") || s.contains("\"") || s.contains("\n") ? "\"" + s.replace("\"", "\"\"") + "\"" : s;
    }

    private static HotelEarningsResponse.Row row(UUID hotel, String name, String currency, List<EscrowItem> list,
                                                 Map<UUID, OrderClient.ItemHotelDto> hotels) {
        List<EscrowItem> live = list.stream().filter(e -> e.getStatus() != EscrowStatus.REFUNDED).toList();
        int nights = live.stream().map(e -> hotels.get(e.getOrderItemId()))
                .mapToInt(h -> h == null || h.nights() == null ? 0 : h.nights()).sum();
        return new HotelEarningsResponse.Row(hotel, name, currency, list.size(), nights,
                add(live, PartnerEarningsService::sales), add(live, EscrowItem::getCommissionAmount), withheld(list),
                sum(list, EscrowStatus.HELD).add(sum(list, EscrowStatus.RELEASED)), sum(list, EscrowStatus.REFUNDED));
    }

    /**
     * What the guest paid for the company's sale, the D136 month end rule (MonthEndService): the charged amount when the
     * company funded the discount (its share is computed on that), else the gross. So brüt - komisyon - stopaj = net.
     */
    static BigDecimal sales(EscrowItem e) {
        if ("PARTNER".equals(e.getDiscountFundedBy()) && e.getChargedAmount() != null) return e.getChargedAmount();
        return e.getGrossAmount();
    }

    private static BigDecimal add(List<EscrowItem> list, java.util.function.Function<EscrowItem, BigDecimal> f) {
        return list.stream().map(f).filter(java.util.Objects::nonNull).reduce(ZERO, BigDecimal::add);
    }

    private static UUID hotelOf(Map<UUID, OrderClient.ItemHotelDto> hotels, EscrowItem e) {
        OrderClient.ItemHotelDto h = hotels.get(e.getOrderItemId());
        // the item must be of this company: never count a row under a hotel package-booking reports for another supplier
        if (h == null || h.hotelId() == null) return null;
        if (h.supplierOrganizationId() != null && !h.supplierOrganizationId().equals(e.getSupplierOrganizationId())) return null;
        return h.hotelId();
    }

    private void requireWide(UUID userId, UUID organizationId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        AuthAccessClient.AccessDecision decision = authAccessClient.check(userId, organizationId, "FINANCE_READ");
        if (decision == null || !decision.allowed()) {
            throw new AccessDeniedException("Not allowed to view earnings of this organization");
        }
        if (!decision.organizationWide()) {
            // D148: balance, payouts and bank account are for the whole company; a hotel manager reads "Otel otel" (D150)
            throw new AccessDeniedException("Kazançlar işletmenin tamamı içindir, yalnız işletme sahibi görür.");
        }
    }

    private List<EscrowItem> rowsOf(UUID organizationId, LocalDate from, LocalDate to) {
        // hog 01.01.2027: default the last 90 days, at most one year per request; a chosen range up to a year stays complete
        // (the CSV of the page is built from these rows)
        LocalDate toDay = to != null ? to : LocalDate.now(ZoneOffset.UTC);
        LocalDate fromDay = from != null ? from : toDay.minusDays(DEFAULT_DAYS - 1);
        if (fromDay.isAfter(toDay) || fromDay.isBefore(toDay.minusDays(MAX_DAYS - 1))) {
            throw new com.waylo.paymentservice.exception.BadRequestException("INVALID_RANGE",
                    "Tarih aralığı en fazla " + MAX_DAYS + " gün olabilir, başlangıç bitişten sonra olamaz.");
        }
        Instant fromTs = fromDay.atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant toTs = toDay.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();
        return escrowRepository.findForSupplier(organizationId, fromTs, toTs);
    }

    private static BigDecimal withheld(List<EscrowItem> items) {
        return items.stream().filter(e -> e.getStatus() != EscrowStatus.REFUNDED)
                .map(PartnerEarningsService::effectiveWithholding)
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
    }

    /** Stopaj that is or will be booked for the partner: 0 once reversed (open ticket, same-month refund). */
    static BigDecimal effectiveWithholding(EscrowItem e) {
        if (e.getWithholdingTaxAmount() == null || e.getWithholdingReversedAt() != null) return BigDecimal.ZERO.setScale(2);
        return e.getWithholdingTaxAmount();
    }

    private static BigDecimal sum(List<EscrowItem> items, EscrowStatus status) {
        // an open-ticket item is RELEASED with no payout to the partner, a TICKETING item is airline money (EscrowItemRepository.COMPANY_MONEY)
        return items.stream().filter(e -> e.getStatus() == status && !"CANCEL_OPEN_TICKET".equals(e.getSettlementReason())
                        && !"TICKETING".equals(e.getSettlementReason()))
                .map(EscrowItem::getSupplierAmount)
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
    }
}
