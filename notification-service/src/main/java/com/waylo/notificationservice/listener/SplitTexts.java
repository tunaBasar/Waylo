package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;

/** Turkish texts of the split-bill events (SPLIT-BILL-CONTRACT.md section 5). Returns {subject, body} or null for unknown types. */
final class SplitTexts {

    private SplitTexts() {}

    static String[] build(OrderEvent e, String appBaseUrl) {
        String link = link(appBaseUrl, "/orders");
        String currency = e.getCurrency() == null ? "TRY" : e.getCurrency();
        switch (e.getEventType()) {
            case "SPLIT_INVITED":
                return new String[]{"Hesap bölüşme daveti",
                        name(e.getOwnerDisplayName()) + " hesabı seninle bölüşmek istiyor: payın "
                                + OrderEventListener.money(e.getShareAmount(), currency) + ", son gün " + OrderEventListener.when(e.getDeadlineAt())
                                + "." + link};
            case "SPLIT_SHARE_DECLINED":
                return new String[]{"Bölüşme payı reddedildi",
                        name(e.getParticipantDisplayName()) + " hesap payını reddetti. Payı başka bir arkadaşına verebilir ya da bölüşmeyi iptal edebilirsin." + link};
            case "SPLIT_CONSENT_CODE":
                // The code is only in this user's notification and e-mail. The first line is also the push text.
                return new String[]{"Pay ödeme onay kodu",
                        name(e.getPayerDisplayName()) + " senin payını ödemek istiyor. Onaylıyorsan bu kodu ona söyle: "
                                + e.getConsentCode() + ". Kod 10 dakika geçerli."};
            case "SPLIT_COMPLETED":
                return new String[]{"Hesap bölüşme tamamlandı",
                        "Herkes payını ödedi, siparişin onaylandı. QR kodların Siparişlerim sayfasında." + link};
            case "SPLIT_EXPIRED":
                boolean amount = e.getRefundAmount() != null && e.getRefundAmount().signum() > 0;
                return new String[]{"Hesap bölüşme süresi doldu",
                        "Süre doldu ve herkes ödemediği için sipariş iptal edildi. Ödediğin pay varsa tamamı iade edilir"
                                + (amount ? " (" + OrderEventListener.money(e.getRefundAmount(), currency) + ")" : "")
                                + ". İade, ödeme yönteminize bankanıza bağlı olarak birkaç iş günü içinde yansır."};
            default:
                return null;
        }
    }

    private static String name(String s) { return s == null || s.isBlank() ? "Bir arkadaşın" : s; }

    private static String link(String appBaseUrl, String path) {
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        return base.isEmpty() ? "" : "\n" + base + path;
    }
}
