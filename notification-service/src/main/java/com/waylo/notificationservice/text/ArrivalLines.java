package com.waylo.notificationservice.text;

import com.waylo.notificationservice.client.HotelArrivalClient;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * D149: the hotel's arrival lines for the order mail. Twin of frontend/src/lib/hotel-arrival.ts (same keys, so the
 * English mail reads like the English screen). Nothing stated: the one "not stated" sentence, never a guess.
 */
public final class ArrivalLines {
    private static final Pattern HM = Pattern.compile("^([01]\\d|2[0-3]):([0-5]\\d)$");

    private ArrivalLines() {}

    static String time(String hm, MailText t) {
        if (hm == null) return "";
        Matcher m = HM.matcher(hm.trim());
        return m.matches() ? t.t("{hh}.{mm}", "hh", m.group(1), "mm", m.group(2)) : "";
    }

    public static List<String> of(HotelArrivalClient.Facts f, MailText t) {
        List<String> lines = new ArrayList<>();
        String from = time(f == null ? null : f.checkInFrom(), t);
        String until = time(f == null ? null : f.checkInUntil(), t);
        if (!from.isEmpty() && !until.isEmpty()) lines.add(t.t("Giriş: {from} ile {until} arası", "from", from, "until", until));
        else if (!from.isEmpty()) lines.add(t.t("Giriş: {from} ve sonrası", "from", from));
        else if (!until.isEmpty()) lines.add(t.t("Giriş: en geç {until}", "until", until));
        else lines.add(t.t("Otel giriş saatini belirtmedi, özel istekle sorun."));
        if (f == null) return lines;
        String out = time(f.checkOutUntil(), t);
        if (!out.isEmpty()) lines.add(t.t("Çıkış: en geç {until}", "until", out));
        String text = f.extrasDepositText() == null ? "" : f.extrasDepositText().trim();
        if ("YES".equals(f.extrasDeposit())) {
            lines.add(text.isEmpty() ? t.t("Otel ekstralar için depozito alır.") : t.t("Otel ekstralar için depozito alır: {text}", "text", text));
        }
        if ("NO".equals(f.extrasDeposit())) lines.add(t.t("Otel ekstralar için depozito almaz."));
        return lines;
    }
}
