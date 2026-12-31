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
                        name(e.getOwnerDisplayName()) + " hesabı sizinle bölüşmek istiyor: payınız "
                                + OrderEventListener.money(e.getShareAmount(), currency) + ", son gün " + OrderEventListener.until(e.getDeadlineAt())
                                + "." + link};
            case "SPLIT_SHARE_DECLINED":
                return new String[]{"Bölüşme payı reddedildi",
                        name(e.getParticipantDisplayName()) + " hesap payını reddetti. Payı başka bir arkadaşınıza verebilir ya da bölüşmeyi iptal edebilirsiniz." + link};
            case "SPLIT_CONSENT_CODE":
                // The code is only in this user's notification and e-mail. The first line is also the push text.
                return new String[]{"Pay ödeme onay kodu",
                        name(e.getPayerDisplayName()) + " sizin payınızı ödemek istiyor. Onaylıyorsanız bu kodu ona söyleyin: "
                                + e.getConsentCode() + ". Kod 10 dakika geçerli."};
            case "SPLIT_COMPLETED":
                return new String[]{"Hesap bölüşme tamamlandı",
                        "Herkes payını ödedi, siparişiniz onaylandı. QR kodlarınız Seyahatlerim sayfasında." + link};
            case "SPLIT_EXPIRED":
                boolean amount = e.getRefundAmount() != null && e.getRefundAmount().signum() > 0;
                return new String[]{"Hesap bölüşme süresi doldu",
                        "Süre doldu ve herkes ödemediği için sipariş iptal edildi. Ödediğiniz pay varsa tamamı iade edilir"
                                + (amount ? " (" + OrderEventListener.money(e.getRefundAmount(), currency) + ")" : "")
                                + ". Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir."};
            default:
                return null;
        }
    }

    private static String name(String s) { return s == null || s.isBlank() ? "Bir arkadaşınız" : s.strip(); }

    private static String link(String appBaseUrl, String path) {
        String base = appBaseUrl == null ? "" : appBaseUrl.trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        return base.isEmpty() ? "" : "\n" + base + path;
    }
}
