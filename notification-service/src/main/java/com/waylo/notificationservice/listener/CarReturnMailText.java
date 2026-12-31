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
        body.append(t.t(NOTICE)).append("\n");
        body.append(t.t("Kayda katılmıyorsanız siparişinizden itiraz edebilirsiniz.")).append("\n");
        String base = appBaseUrl == null ? "" : appBaseUrl.trim().replaceAll("/+$", "");
        String link = e.getLink() != null && e.getLink().startsWith("/") ? e.getLink() : "/orders";
        body.append(t.t("Ayrıntıları görün: {link}", "link", base + link));
        return new String[] {subject, body.toString()};
    }

    /** Company: daily reminder while a picked up car's return is not recorded. Null for an unknown decision. */
    static String[] companyReminder(PartnerEvent e) {
        if (!"REMINDER".equals(e.getDecision())) return null;
        return new String[] {"Dönüş onayı bekliyor",
                "Teslim ettiğiniz bir aracın dönüşü henüz kaydedilmedi. Dönüşü kaydettiğinizde ödemeniz açılır."};
    }
}
