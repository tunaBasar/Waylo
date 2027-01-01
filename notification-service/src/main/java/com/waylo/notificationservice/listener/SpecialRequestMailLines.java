package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.text.MailText;

/**
 * SPECIAL-REQUESTS-CONTRACT.md 3 and 4: the lines under an item of the confirmation and the new-order mail. The customer's
 * text is printed as plain text (MailBody escapes it and links only our own site; links are rejected at input anyway).
 */
final class SpecialRequestMailLines {

    private SpecialRequestMailLines() { }

    static String of(OrderEvent.Item i, MailText t) {
        StringBuilder sb = new StringBuilder();
        if (i.otherGuests() != null && !i.otherGuests().isBlank()) {
            sb.append("  ").append(t.t("Misafirler: {names}", "names", oneLine(i.otherGuests()))).append("\n");
        }
        if (i.specialRequest() != null && !i.specialRequest().isBlank()) {
            sb.append("  ").append(t.t("Özel istek: {text}", "text", oneLine(i.specialRequest()))).append("\n");
        }
        return sb.toString();
    }

    private static String oneLine(String s) {
        return s.strip().replaceAll("\\s+", " ");
    }

    /** 1c: the customer's confirmation mail tells a flight passenger with a need what to do (no field, no invented phone). */
    static String flight(OrderEvent.Item i, MailText t) {
        if (!"FLIGHT".equals(i.vertical())) return "";
        return "  " + t.t("Özel bir ihtiyacınız varsa (yardım, tekerlekli sandalye, rehber köpek) rezervasyon kodunuzla havayoluna doğrudan bildirin, mümkün olduğunca erken ve en geç uçuştan 48 saat önce.") + "\n";
    }
}
