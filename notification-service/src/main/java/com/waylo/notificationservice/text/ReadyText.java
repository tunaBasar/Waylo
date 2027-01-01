package com.waylo.notificationservice.text;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Contract 9.3 (hog): package-booking and bus-service send ready-made Turkish sentences (cancel rule, cancel reason).
 * Fixed sentences go through the dictionary; sentences with a date, hour count, company or failure reason are
 * recognised here and rebuilt from the same English as frontend/src/locales/en.json, dates in the reader's format.
 * Anything unknown stays Turkish, as with every missing translation.
 */
public final class ReadyText {

    private static final DateTimeFormatter DMY = DateTimeFormatter.ofPattern("dd.MM.yyyy");
    private static final DateTimeFormatter DMY_HM = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm");
    private static final DateTimeFormatter HM = DateTimeFormatter.ofPattern("HH:mm");

    private static final Pattern END_OF_DAY = Pattern.compile("(\\d{2}\\.\\d{2}\\.\\d{4}) gün sonuna kadar ücretsiz iptal");
    private static final Pattern UNTIL_TIME = Pattern.compile("(\\d{2}\\.\\d{2}\\.\\d{4} \\d{2}:\\d{2}) saatine kadar ücretsiz iptal");
    /** y10: rule and date in one sentence ("Kalkıştan 12 saat öncesine, 14.01.2027 20:00 saatine kadar ücretsiz iptal"). */
    private static final Pattern HOURS_AND_TIME = Pattern.compile("(?:Kalkıştan|Araç alışından|Başlangıçtan) (\\d+) saat öncesine, (\\d{2}\\.\\d{2}\\.\\d{4} \\d{2}:\\d{2}) saatine kadar ücretsiz iptal");
    private static final Pattern HOURS_BEFORE = Pattern.compile("(?:Başlangıçtan (\\d+) saat öncesine|Başlangıca (\\d+) saat kalaya) kadar ücretsiz iptal");
    private static final Pattern TICKET_FAILED = Pattern.compile("Bilet kesilemedi: (.+)\\. Ödemeniz iade edildi\\.");
    private static final Pattern BUS_CANCELLED = Pattern.compile(
            "(?s)(.+) (\\d{2}\\.\\d{2}\\.\\d{4}) (\\d{2}:\\d{2}) seferini iptal etti, ödemeniz iade edildi\\.(?:\\nFirmanın açıklaması: (.*))?");
    /** TourDepartureCancelService: "{agency} bu turu iptal etti: {reason}", the agency's reason stays as written. */
    private static final Pattern TOUR_CANCELLED = Pattern.compile("(?s)(.+?) bu turu iptal etti: (.*)");

    /** OrderServiceImpl.ticketFailureText reasons (package-booking-service). */
    static final Map<String, String> TICKET_REASONS = Map.of(
            "uçuşun fiyatı değişti", "the fare of the flight changed",
            "teklifin süresi doldu", "the offer expired",
            "uçuşun saatleri değişti", "the flight times changed",
            "yolcu bilgileri havayolu tarafından kabul edilmedi", "the airline did not accept the passenger details",
            "havayoluna ödeme şu an yapılamıyor", "payment to the airline is not possible right now",
            "havayoluna şu an ulaşılamıyor", "the airline cannot be reached right now");

    private ReadyText() {
    }

    /** The sentence in the reader's language; Turkish readers get it byte for byte. */
    public static String of(String turkish, MailText t) {
        if (turkish == null) return null;
        String s = turkish.trim();
        if (!t.english()) return s;
        String fixed = t.t(s);
        if (!fixed.equals(s)) return fixed;
        Matcher m = END_OF_DAY.matcher(s);
        if (m.matches()) {
            return "Free cancellation until the end of " + t.date().format(LocalDate.parse(m.group(1), DMY));
        }
        m = HOURS_AND_TIME.matcher(s);
        if (m.matches()) {
            return "Free cancellation up to " + m.group(1) + ("1".equals(m.group(1)) ? " hour" : " hours") + " before the start, until "
                    + t.dateTime().format(LocalDateTime.parse(m.group(2), DMY_HM));
        }
        m = UNTIL_TIME.matcher(s);
        if (m.matches()) {
            return "Free cancellation until " + t.dateTime().format(LocalDateTime.parse(m.group(1), DMY_HM));
        }
        m = HOURS_BEFORE.matcher(s);
        if (m.matches()) {
            String n = m.group(1) != null ? m.group(1) : m.group(2);
            return "Free cancellation up to " + n + ("1".equals(n) ? " hour" : " hours") + " before the start";
        }
        m = TICKET_FAILED.matcher(s);
        if (m.matches() && TICKET_REASONS.containsKey(m.group(1))) {
            return "The ticket could not be issued: " + TICKET_REASONS.get(m.group(1)) + ". Your payment has been refunded.";
        }
        m = BUS_CANCELLED.matcher(s);
        if (m.matches()) {
            String company = "Otobüs firması".equals(m.group(1)) ? "The bus company" : m.group(1);
            String head = company + " cancelled the trip on " + t.date().format(LocalDate.parse(m.group(2), DMY))
                    + " at " + HM.format(HM.parse(m.group(3))) + ", your payment has been refunded.";
            // the company's own words stay as written
            return m.group(4) == null ? head : head + "\nCompany's explanation: " + m.group(4);
        }
        m = TOUR_CANCELLED.matcher(s);
        if (m.matches()) return m.group(1) + " cancelled this tour: " + m.group(2);
        return s;
    }
}
