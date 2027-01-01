package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderInvoice;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderSplitShare;
import com.waylo.packagebookingservice.domain.SplitShareStatus;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.repository.OrderInvoiceRepository;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import com.waylo.packagebookingservice.repository.OrderSplitRepository;
import com.waylo.packagebookingservice.repository.OrderSplitShareRepository;
import com.waylo.packagebookingservice.specialrequest.SpecialRequestRules;
import com.waylo.packagebookingservice.specialrequest.SpecialRequestService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * COMPANY-CUSTOMERS-CONTRACT 2 "Döküm al" and 2.2 cost code. Rows are every paid order of the customer in the range (not
 * only the loaded page), by purchase or by first travel day (Europe/Istanbul). An order with a split shows one row per
 * paid share of this customer (the payer's part), the amounts of the share; the whole order otherwise. Own orders only.
 */
@Service
public class StatementService {

    public static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");
    public static final int MAX_DAYS = 366;
    public static final int MAX_COST_CODE = 40;
    private static final Set<SplitShareStatus> PAID_SHARE = EnumSet.of(SplitShareStatus.PAID, SplitShareStatus.REFUNDED);

    private final OrderRepository orders;
    private final OrderItemRepository items;
    private final OrderInvoiceRepository invoices;
    private final OrderSplitRepository splits;
    private final OrderSplitShareRepository shares;
    private final SpecialRequestService specialRequests;

    public StatementService(OrderRepository orders, OrderItemRepository items, OrderInvoiceRepository invoices,
                            OrderSplitRepository splits, OrderSplitShareRepository shares, SpecialRequestService specialRequests) {
        this.orders = orders;
        this.items = items;
        this.invoices = invoices;
        this.splits = splits;
        this.shares = shares;
        this.specialRequests = specialRequests;
    }

    /** share: true when the row is the customer's paid share of a split order. kindCodes: the verticals, the client translates them. */
    public record Row(UUID orderId, String orderCode, LocalDate purchaseDate, String kinds, String description, String travellers,
                      LocalDate serviceStart, LocalDate serviceEnd, BigDecimal gross, BigDecimal vat, BigDecimal serviceFee,
                      BigDecimal refunded, BigDecimal remaining, String invoiceTitle, String costCode, boolean share,
                      List<String> kindCodes) {}

    public record Totals(int count, BigDecimal gross, BigDecimal vat, BigDecimal serviceFee, BigDecimal refunded, BigDecimal remaining) {}

    public record Statement(LocalDate from, LocalDate to, String by, List<Row> rows, Totals totals) {}

    @Transactional(readOnly = true)
    public Statement statement(UUID userId, LocalDate from, LocalDate to, String by) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        String mode = by == null || by.isBlank() ? "PURCHASE" : by.trim().toUpperCase(java.util.Locale.ROOT);
        if (!mode.equals("PURCHASE") && !mode.equals("TRAVEL")) throw invalid("by", "Tarih türü satın alma ya da seyahat olmalı.");
        if (from == null || to == null || to.isBefore(from)) throw invalid("from", "Başlangıç ve bitiş tarihini seçin, bitiş başlangıçtan önce olamaz.");
        if (ChronoUnit.DAYS.between(from, to) >= MAX_DAYS) throw invalid("to", "Döküm en fazla 366 günü kapsayabilir.");

        List<Row> rows = new ArrayList<>();
        List<Order> own = orders.findByCustomerIdOrderByCreatedAtDesc(userId).stream().filter(OrderInvoiceService::paid).toList();
        Set<UUID> splitIds = splits.findAllById(own.stream().map(Order::getId).toList()).stream()
                .map(s -> s.getOrderId()).collect(Collectors.toSet());
        for (Order o : own) {
            if (splitIds.contains(o.getId())) continue; // shown through the shares below
            rows.add(row(o, items.findByOrderId(o.getId()), null));
        }
        List<OrderSplitShare> mine = shares.findByParticipantIdAndStatusIn(userId, PAID_SHARE).stream()
                .filter(s -> s.getPayerId() == null || userId.equals(s.getPayerId())).toList();
        Map<UUID, Order> byId = orders.findAllById(mine.stream().map(OrderSplitShare::getOrderId).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(Order::getId, o -> o));
        for (OrderSplitShare s : mine) {
            Order o = byId.get(s.getOrderId());
            if (o != null) rows.add(row(o, items.findByOrderId(o.getId()), s));
        }
        List<Row> inRange = rows.stream().filter(r -> {
            LocalDate d = mode.equals("TRAVEL") ? r.serviceStart() : r.purchaseDate();
            return d != null && !d.isBefore(from) && !d.isAfter(to);
        }).sorted(Comparator.comparing((Row r) -> mode.equals("TRAVEL") ? r.serviceStart() : r.purchaseDate())
                .thenComparing(Row::orderCode)).toList();
        BigDecimal g = BigDecimal.ZERO, v = BigDecimal.ZERO, f = BigDecimal.ZERO, rf = BigDecimal.ZERO, rm = BigDecimal.ZERO;
        for (Row r : inRange) {
            g = g.add(r.gross()); v = v.add(r.vat()); f = f.add(r.serviceFee()); rf = rf.add(r.refunded()); rm = rm.add(r.remaining());
        }
        return new Statement(from, to, mode, inRange, new Totals(inRange.size(), g, v, f, rf, rm));
    }

    Row row(Order o, List<OrderItem> its, OrderSplitShare share) {
        BigDecimal vat = BigDecimal.ZERO, fee = BigDecimal.ZERO, refunded = BigDecimal.ZERO;
        Set<String> kinds = new LinkedHashSet<>();
        Set<String> codes = new LinkedHashSet<>();
        Set<String> names = new LinkedHashSet<>();
        List<String> desc = new ArrayList<>();
        LocalDate start = null, end = null;
        // s5-kurumsal-3: every guest per room ("1. oda: Cem Arslan, Deniz Kaya; 2. oda: Ayşe Yıldız"), never the request text
        var guestRows = specialRequests.byItems(its.stream().map(OrderItem::getId).toList());
        for (OrderItem i : its) {
            if (i.getVertical() != null) { kinds.add(kindLabel(i.getVertical().name())); codes.add(i.getVertical().name()); }
            desc.add(i.getDescription());
            vat = vat.add(nz(i.getTaxAmount()));
            fee = fee.add(nz(i.getServiceFeeAmount()));
            refunded = refunded.add(nz(i.getRefundAmount())).add(nz(i.getSeatRefundAmount()));
            String n = ((i.getPassengerFirstName() == null ? "" : i.getPassengerFirstName()) + " "
                    + (i.getPassengerLastName() == null ? "" : i.getPassengerLastName())).trim();
            var guests = i.getId() == null ? null : guestRows.get(i.getId());
            String rooms = guests == null || guests.guestNames() == null ? null : SpecialRequestRules.namesLine(n, guests.guestNames());
            if (rooms != null) names.add(rooms);
            else if (!n.isEmpty()) names.add(n);
            LocalDate s = serviceStart(i), e = serviceEnd(i);
            if (s != null && (start == null || s.isBefore(start))) start = s;
            if (e != null && (end == null || e.isAfter(end))) end = e;
        }
        BigDecimal gross = nz(o.getTotalAmount());
        Instant paid = o.getPaidAt() != null ? o.getPaidAt() : o.getCreatedAt();
        if (share != null) {
            // The payer's part: the share amount; taxes, fee and refunds in the same proportion of the order, HALF_UP.
            BigDecimal part = nz(share.getAmount());
            BigDecimal ratio = gross.signum() == 0 ? BigDecimal.ZERO : part.divide(gross, 10, RoundingMode.HALF_UP);
            vat = vat.multiply(ratio).setScale(2, RoundingMode.HALF_UP);
            fee = fee.multiply(ratio).setScale(2, RoundingMode.HALF_UP);
            refunded = share.getStatus() == SplitShareStatus.REFUNDED ? part : refunded.multiply(ratio).setScale(2, RoundingMode.HALF_UP);
            gross = part;
            if (share.getPaidAt() != null) paid = share.getPaidAt();
        }
        String title = invoices.findById(o.getId()).filter(inv -> inv.getKind() == OrderInvoice.Kind.COMPANY)
                .map(OrderInvoice::getTitle).orElse(null);
        BigDecimal remaining = gross.subtract(refunded).max(BigDecimal.ZERO);
        return new Row(o.getId(), o.getId().toString().substring(0, 8), paid == null ? null : paid.atZone(ISTANBUL).toLocalDate(),
                String.join(", ", kinds), String.join("; ", desc), String.join(", ", names), start, end,
                gross.setScale(2, RoundingMode.HALF_UP), vat.setScale(2, RoundingMode.HALF_UP), fee.setScale(2, RoundingMode.HALF_UP),
                refunded.setScale(2, RoundingMode.HALF_UP), remaining.setScale(2, RoundingMode.HALF_UP), title, o.getCostCode(), share != null,
                List.copyOf(codes));
    }

    /** UTF-8 with BOM and semicolons so Excel opens it with the Turkish letters; formula cells are escaped. */
    public byte[] csv(Statement s) {
        StringBuilder sb = new StringBuilder("\uFEFF");
        sb.append("Sipariş no;Satın alma tarihi;Tür;Açıklama;Yolcular;Hizmet başlangıcı;Hizmet bitişi;Brüt (TL);KDV (TL);Hizmet bedeli (TL);İade (TL);Kalan (TL);Fatura unvanı;Masraf ya da proje kodu;Pay\r\n");
        for (Row r : s.rows()) {
            sb.append(cell(r.orderCode())).append(';').append(day(r.purchaseDate())).append(';').append(cell(r.kinds())).append(';')
                    .append(cell(r.description())).append(';').append(cell(r.travellers())).append(';').append(day(r.serviceStart())).append(';')
                    .append(day(r.serviceEnd())).append(';').append(money(r.gross())).append(';').append(money(r.vat())).append(';')
                    .append(money(r.serviceFee())).append(';').append(money(r.refunded())).append(';').append(money(r.remaining())).append(';')
                    .append(cell(r.invoiceTitle())).append(';').append(cell(r.costCode())).append(';').append(r.share() ? "Bölüşülen sipariş, sizin payınız" : "")
                    .append("\r\n");
        }
        Totals t = s.totals();
        sb.append("Toplam (").append(t.count()).append(" satır);;;;;;;").append(money(t.gross())).append(';').append(money(t.vat())).append(';')
                .append(money(t.serviceFee())).append(';').append(money(t.refunded())).append(';').append(money(t.remaining())).append(";;;\r\n");
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    /** Before and after paying, the customer only (a split participant cannot set it). Blank clears. */
    @Transactional
    public String setCostCode(UUID userId, UUID orderId, String raw) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        Order o = orders.findById(orderId).filter(x -> userId.equals(x.getCustomerId()))
                .orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
        String v = raw == null ? "" : raw.strip().replaceAll("\\s+", " ");
        if (v.length() > MAX_COST_CODE) throw invalid("costCode", "Masraf ya da proje kodu en fazla 40 karakter olabilir.");
        if (v.chars().anyMatch(Character::isISOControl)) throw invalid("costCode", "Masraf ya da proje kodunda geçersiz karakter var.");
        o.setCostCode(v.isEmpty() ? null : v);
        orders.save(o);
        return o.getCostCode();
    }

    @Transactional(readOnly = true)
    public String costCode(UUID userId, UUID orderId) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        return orders.findById(orderId).filter(x -> userId.equals(x.getCustomerId()))
                .orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId)).getCostCode();
    }

    static LocalDate serviceStart(OrderItem i) {
        if (i.getCheckIn() != null) return i.getCheckIn();
        if (i.getPickupAt() != null) return i.getPickupAt().toLocalDate();
        if (i.getDepartureAt() != null) return i.getDepartureAt().atZone(ISTANBUL).toLocalDate();
        return null;
    }

    static LocalDate serviceEnd(OrderItem i) {
        if (i.getCheckOut() != null) return i.getCheckOut();
        if (i.getReturnAt() != null) return i.getReturnAt().toLocalDate();
        if (i.getArrivalAt() != null) return i.getArrivalAt().atZone(ISTANBUL).toLocalDate();
        return serviceStart(i);
    }

    static String kindLabel(String vertical) {
        return switch (vertical) {
            case "HOTEL" -> "Otel";
            case "FLIGHT" -> "Uçuş";
            case "BUS" -> "Otobüs";
            case "CAR" -> "Araç";
            case "TOUR" -> "Tur";
            default -> vertical;
        };
    }

    static String cell(String v) {
        if (v == null) return "";
        String s = v;
        if (!s.isEmpty() && "=+-@\t\r".indexOf(s.charAt(0)) >= 0) s = "'" + s;
        if (s.contains(";") || s.contains("\"") || s.contains("\n") || s.contains("\r")) s = "\"" + s.replace("\"", "\"\"") + "\"";
        return s;
    }

    /** Excel in Turkish reads "1234,50". */
    static String money(BigDecimal v) {
        return v == null ? "" : v.setScale(2, RoundingMode.HALF_UP).toPlainString().replace('.', ',');
    }

    static String day(LocalDate d) {
        return d == null ? "" : String.format("%02d.%02d.%04d", d.getDayOfMonth(), d.getMonthValue(), d.getYear());
    }

    private static BigDecimal nz(BigDecimal v) { return v == null ? BigDecimal.ZERO : v; }

    private static BusinessRuleException invalid(String field, String message) {
        return new BusinessRuleException("STATEMENT_INVALID", message, Map.of("field", field));
    }
}
