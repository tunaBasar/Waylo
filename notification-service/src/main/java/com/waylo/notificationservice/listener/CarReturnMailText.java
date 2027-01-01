package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.PartnerEvent;

/** DECISIONS-3112 1.5 and 1.6: texts of the car return mails (customer: record saved, company: return not recorded). */
final class CarReturnMailText {

    static final String EVENT_TYPE = "CAR_RETURN_RECORDED";
    static final String NOTICE = "Bu tutarları Waylo tahsil etmez, depozitonuzdan firma düşer.";

    private CarReturnMailText() { }

    /** Customer: the company recorded or corrected the return. One sentence, the damage hint, the charges notice, one link. */
    static String[] customer(PartnerEvent e, String appBaseUrl) {
        return customer(e, appBaseUrl, com.waylo.notificationservice.text.MailText.TR);
    }

    /** DECISIONS-3112 9.3: in the customer's language. */
    static String[] customer(PartnerEvent e, String appBaseUrl, com.waylo.notificationservice.text.MailText t) {
        boolean corrected = "CORRECTED".equals(e.getDecision());
        boolean damage = "DAMAGE".equals(e.getSubjectName());
        String subject = corrected ? t.t("Araç iade kaydınız güncellendi") : t.t("Aracınızın iadesi kaydedildi");
        StringBuilder body = new StringBuilder(corrected
                ? t.t("Kiralama firması araç iade kaydını güncelledi.")
                : t.t("Kiralama firması aracın iadesini kaydetti.")).append("\n");
        if (damage) body.append(t.t("Firma araçta hasar kaydetti. Fotoğrafları ve notu siparişinizde görebilirsiniz.")).append("\n");
        String amounts = amountsLine(e.getAmounts(), e.getCurrency(), t);
        if (amounts != null) body.append(t.t("Firmanın kaydettiği ek tutarlar: {amounts}", "amounts", amounts)).append("\n");
        body.append(t.t(NOTICE)).append("\n");
        body.append(t.t("Kayda katılmıyorsanız siparişinizden itiraz edebilirsiniz.")).append("\n");
        String base = appBaseUrl == null ? "" : appBaseUrl.trim().replaceAll("/+$", "");
        String link = e.getLink() != null && e.getLink().startsWith("/") ? e.getLink() : "/orders";
        body.append(t.t("Ayrıntıları görün: {link}", "link", base + link));
        return new String[] {subject, body.toString()};
    }

    private static final java.util.Map<String, String> CHARGE_TR = java.util.Map.of("LATE", "Geç iade", "KM", "Ek kilometre",
            "FUEL", "Yakıt farkı", "DAMAGE", "Hasar", "CLEANING", "Temizlik", "OTHER", "Diğer");

    /** "Geç iade 500,00 TL, Yakıt farkı 300,00 TL"; null without amounts or for an unreadable value. */
    static String amountsLine(String amounts, String currency, com.waylo.notificationservice.text.MailText t) {
        if (amounts == null || amounts.isBlank()) return null;
        java.util.List<String> parts = new java.util.ArrayList<>();
        for (String a : amounts.split(";")) {
            String[] kv = a.split("=", 2);
            if (kv.length != 2 || !CHARGE_TR.containsKey(kv[0])) continue;
            try {
                parts.add(t.t(CHARGE_TR.get(kv[0])) + " " + t.money(new java.math.BigDecimal(kv[1]), currency));
            } catch (NumberFormatException ex) {
                // a broken value is left out, the order page shows the record
            }
        }
        return parts.isEmpty() ? null : String.join(", ", parts);
    }

    /** Company: daily reminder while a picked up car's return is not recorded. Null for an unknown decision. */
    static String[] companyReminder(PartnerEvent e) {
        if (!"REMINDER".equals(e.getDecision())) return null;
        return new String[] {"Dönüş onayı bekliyor",
                "Teslim ettiğiniz bir aracın dönüşü henüz kaydedilmedi. Dönüşü kaydettiğinizde ödemeniz açılır."};
    }
}
