package com.waylo.hotelservice.report;

import com.waylo.hotelservice.report.ReportDtos.LeadTimeBucket;
import com.waylo.hotelservice.report.ReportDtos.MonthReport;
import com.waylo.hotelservice.report.ReportDtos.Money;

import java.math.BigDecimal;
import java.util.List;
import java.util.stream.Collectors;

/**
 * CSV for Turkish Excel: UTF-8 with BOM, semicolon separator, decimal comma, one metric per row with its formula.
 * Amounts say whether they are what the guest paid (the hotel's share is not part of this report).
 */
public final class ReportCsv {

    private ReportCsv() {}

    public static String of(String scope, MonthReport r) {
        StringBuilder sb = new StringBuilder("\uFEFF");
        row(sb, "Rapor", "Değer", "Para birimi", "Formül");
        row(sb, "Kapsam", scope, "", "");
        row(sb, "Ay", r.month(), "", "");
        row(sb, "Satılabilir oda gecesi", String.valueOf(r.availableNights()), "", "Her gece için kontenjan - kullanım dışı, ay boyunca toplam");
        row(sb, "Waylo ile satılan oda gecesi", String.valueOf(r.wayloSoldNights()), "", "Onaylı Waylo rezervasyonlarında oda sayısı x gece");
        row(sb, "Sizin sattığınız oda gecesi", String.valueOf(r.ownSoldNights()), "", "Kendi satışlarınızın bu aydaki oda geceleri");
        row(sb, "Toplam satılan oda gecesi", String.valueOf(r.soldNights()), "", "Waylo + sizin satışınız");
        row(sb, "Doluluk (%)", dec(r.occupancyPercent()), "", "Toplam satılan oda gecesi / satılabilir oda gecesi x 100");
        money(sb, "Konuğun ödediği tutar (Waylo satışları, komisyon düşülmeden)", r.guestPaidRevenue(),
                "Konaklama tarihine göre onaylı Waylo rezervasyonlarının gece fiyatları toplamı");
        money(sb, "Satılan gece başına konuğun ödediği ortalama", r.guestPaidPerSoldNight(),
                "Konuğun ödediği tutar / Waylo ile satılan oda gecesi (kendi satışlarınızın fiyatı kayıtlı değil)");
        money(sb, "Satılabilir gece başına konuğun ödediği tutar", r.guestPaidPerAvailableNight(),
                "Konuğun ödediği tutar / satılabilir oda gecesi");
        row(sb, "Onaylı Waylo rezervasyonu", String.valueOf(r.wayloBookings()), "", "Bu ay giriş yapan onaylı rezervasyon sayısı");
        row(sb, "İptal", String.valueOf(r.cancellations()), "", "Onaylandıktan sonra iptal edilen, bu ay girişli rezervasyonlar");
        for (LeadTimeBucket b : r.leadTime()) {
            String label = b.toDays() == null ? b.fromDays() + " gün ve üzeri önceden" : b.fromDays() + "-" + b.toDays() + " gün önceden";
            row(sb, "Rezervasyon zamanı: " + label, String.valueOf(b.bookings()), "", "Onay tarihi ile giriş tarihi arasındaki gün");
        }
        return sb.toString();
    }

    private static void money(StringBuilder sb, String label, List<Money> list, String formula) {
        if (list.isEmpty()) {
            row(sb, label, "0", "", formula);
        }
        for (Money m : list) {
            row(sb, label, dec(m.amount()), m.currency(), formula);
        }
    }

    static String dec(BigDecimal v) {
        return v == null ? "" : v.toPlainString().replace('.', ',');
    }

    private static void row(StringBuilder sb, String... cells) {
        sb.append(List.of(cells).stream().map(ReportCsv::cell).collect(Collectors.joining(";"))).append("\r\n");
    }

    static String cell(String v) {
        String s = v == null ? "" : v;
        // formula injection guard for Excel
        if (!s.isEmpty() && "=+-@".indexOf(s.charAt(0)) >= 0 && !s.matches("-?\\d+(,\\d+)?")) {
            s = "'" + s;
        }
        if (s.contains(";") || s.contains("\"") || s.contains("\n") || s.contains("\r")) {
            s = "\"" + s.replace("\"", "\"\"") + "\"";
        }
        return s;
    }
}
