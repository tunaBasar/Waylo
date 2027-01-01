package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.text.MailText;

import java.math.BigDecimal;
import java.util.List;
import java.util.stream.Collectors;

/**
 * PERSONA-FIXES-CONTRACT.md 12.11: refund texts of a split order. Every payer with an amount gets his own message, the
 * owner's cancellation mail lists the shares. Wording of 9.4 ("... iade edildi. Tutarın kartınıza yansıması ...").
 * DECISIONS-3112 9.3: in the recipient's language.
 */
final class SplitRefundTexts {

    static final String BANK_NOTE = "Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.";
    static final String PAYER_SUBJECT = "Payınızdan iade yapıldı";

    private SplitRefundTexts() {}

    /** The payers with an amount of a paid split order's cancellation, else an empty list (single payer: nothing changes). */
    static List<OrderEvent.PayerRefund> payers(OrderEvent e) {
        if (e == null || !"ORDER_CANCELLED".equals(e.getEventType()) || !e.isPaid() || e.getPayerRefunds() == null) return List.of();
        return e.getPayerRefunds().stream()
                .filter(p -> p != null && p.userId() != null && p.amount() != null && p.amount().signum() > 0).toList();
    }

    /** "₺1.000,00" (TRY) or "1.000,00 EUR". */
    static String amount(BigDecimal v, String currency) {
        return MailText.TR.lira(v, currency);
    }

    static String ownerLine(OrderEvent e) {
        return ownerLine(e, MailText.TR);
    }

    /**
     * Refund line of the owner's cancellation mail: "₺2.000,00 iade edildi: Gamze Ö. ₺1.000,00, Ahmet D. ₺1.000,00. Tutarın ...".
     * Null when the order has no payer list (the caller keeps the single payer sentence).
     */
    static String ownerLine(OrderEvent e, MailText t) {
        List<OrderEvent.PayerRefund> payers = payers(e);
        if (payers.isEmpty()) return null;
        String shares = payers.stream()
                .map(p -> (p.displayName() == null || p.displayName().isBlank() ? t.t("Bir katılımcı") : p.displayName().trim())
                        + " " + t.lira(p.amount(), e.getCurrency()))
                .collect(Collectors.joining(", "));
        return t.t("{amount} iade edildi: {shares}.", "amount", t.lira(e.getRefundAmount(), e.getCurrency()), "shares", shares)
                + " " + t.t(BANK_NOTE);
    }

    static String[] payerText(OrderEvent e, OrderEvent.PayerRefund p) {
        return payerText(e, p, MailText.TR);
    }

    /** {subject, body} of one payer's own message; the first body line is the push text. */
    static String[] payerText(OrderEvent e, OrderEvent.PayerRefund p, MailText t) {
        String body = t.t("Payınızdan {amount} iade edildi.", "amount", t.lira(p.amount(), e.getCurrency())) + " " + t.t(BANK_NOTE)
                + "\n" + t.t("Sipariş no: {orderId}", "orderId", com.waylo.notificationservice.text.OrderCode.of(e.getOrderId()));
        return new String[]{t.t(PAYER_SUBJECT), body};
    }
}
