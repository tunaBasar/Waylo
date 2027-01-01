package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.text.MailText;

/**
 * Texts of the split-bill events (SPLIT-BILL-CONTRACT.md section 5), in the recipient's language (DECISIONS-3112 9.3).
 * Returns {subject, body} or null for unknown types.
 */
final class SplitTexts {

    private SplitTexts() {}

    static String[] build(OrderEvent e, String appBaseUrl) {
        return build(e, appBaseUrl, MailText.TR);
    }

    static String[] build(OrderEvent e, String appBaseUrl, MailText t) {
        String link = link(appBaseUrl, "/orders", t);
        String currency = e.getCurrency() == null ? "TRY" : e.getCurrency();
        switch (e.getEventType()) {
            case "SPLIT_INVITED":
                // D145: a share for several people says so ("3 kişi için payınız")
                if (e.getShareParts() != null && e.getShareParts() > 1) {
                    return new String[]{t.t("Hesap bölüşme daveti"),
                            t.t("{name} hesabı sizinle bölüşmek istiyor: {parts} kişi için payınız {amount}, son gün {deadline}.",
                                    "name", name(e.getOwnerDisplayName(), t), "parts", String.valueOf(e.getShareParts()),
                                    "amount", t.money(e.getShareAmount(), currency),
                                    "deadline", OrderEventListener.until(e.getDeadlineAt(), t)) + link};
                }
                return new String[]{t.t("Hesap bölüşme daveti"),
                        t.t("{name} hesabı sizinle bölüşmek istiyor: payınız {amount}, son gün {deadline}.",
                                "name", name(e.getOwnerDisplayName(), t), "amount", t.money(e.getShareAmount(), currency),
                                "deadline", OrderEventListener.until(e.getDeadlineAt(), t)) + link};
            case "SPLIT_SHARE_DECLINED":
                return new String[]{t.t("Bölüşme payı reddedildi"),
                        t.t("{name} hesap payını reddetti. Payı başka bir arkadaşınıza verebilir ya da bölüşmeyi iptal edebilirsiniz.",
                                "name", name(e.getParticipantDisplayName(), t)) + link};
            case "SPLIT_CONSENT_CODE":
                // The code is only in this user's notification and e-mail. The first line is also the push text.
                return new String[]{t.t("Pay ödeme onay kodu"),
                        t.t("{name} sizin payınızı ödemek istiyor. Onaylıyorsanız bu kodu ona söyleyin: {code}. Kod 10 dakika geçerli.",
                                "name", name(e.getPayerDisplayName(), t), "code", e.getConsentCode())};
            case "SPLIT_COMPLETED":
                return new String[]{t.t("Hesap bölüşme tamamlandı"),
                        t.t("Herkes payını ödedi, siparişiniz onaylandı. QR kodlarınız Seyahatlerim sayfasında.") + link};
            case "SPLIT_EXPIRED":
                boolean amount = e.getRefundAmount() != null && e.getRefundAmount().signum() > 0;
                return new String[]{t.t("Hesap bölüşme süresi doldu"),
                        (amount
                                ? t.t("Süre doldu ve herkes ödemediği için sipariş iptal edildi. Ödediğiniz pay varsa tamamı iade edilir ({amount}).",
                                        "amount", t.money(e.getRefundAmount(), currency))
                                : t.t("Süre doldu ve herkes ödemediği için sipariş iptal edildi. Ödediğiniz pay varsa tamamı iade edilir."))
                                + " " + t.t(SplitRefundTexts.BANK_NOTE)};
            default:
                return null;
        }
    }

    private static String name(String s, MailText t) { return s == null || s.isBlank() ? t.t("Bir arkadaşınız") : s.strip(); }

    private static String link(String appBaseUrl, String path, MailText t) {
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        return base.isEmpty() ? "" : "\n" + t.t("Siparişleriniz: {url}", "url", base + path);
    }
}
