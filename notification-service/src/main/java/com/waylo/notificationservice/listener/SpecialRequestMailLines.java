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
            sb.append("  ").append(t.t("Diğer misafirler: {names}", "names", oneLine(i.otherGuests()))).append("\n");
        }
        if (i.specialRequest() != null && !i.specialRequest().isBlank()) {
            sb.append("  ").append(t.t("Özel istek: {text}", "text", oneLine(i.specialRequest()))).append("\n");
        }
        return sb.toString();
    }

    private static String oneLine(String s) {
        return s.strip().replaceAll("\\s+", " ");
    }
}
