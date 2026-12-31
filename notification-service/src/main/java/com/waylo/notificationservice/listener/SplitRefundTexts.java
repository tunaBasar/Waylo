package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

/**
 * PERSONA-FIXES-CONTRACT.md 12.11: refund texts of a split order. Every payer with an amount gets his own message, the
 * owner's cancellation mail lists the shares. Wording of 9.4 ("... iade edildi. Tutarın kartınıza yansıması ...").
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
        BigDecimal x = (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_EVEN);
        DecimalFormat f = new DecimalFormat("#,##0.00", DecimalFormatSymbols.getInstance(Locale.forLanguageTag("tr-TR")));
        return currency == null || "TRY".equals(currency) ? "₺" + f.format(x) : f.format(x) + " " + currency;
    }

    /**
     * Refund line of the owner's cancellation mail: "₺2.000,00 iade edildi: Gamze Ö. ₺1.000,00, Ahmet D. ₺1.000,00. Tutarın ...".
     * Null when the order has no payer list (the caller keeps the single payer sentence).
     */
    static String ownerLine(OrderEvent e) {
        List<OrderEvent.PayerRefund> payers = payers(e);
        if (payers.isEmpty()) return null;
        String shares = payers.stream()
                .map(p -> (p.displayName() == null || p.displayName().isBlank() ? "Bir katılımcı" : p.displayName().trim())
                        + " " + amount(p.amount(), e.getCurrency()))
                .collect(Collectors.joining(", "));
        return amount(e.getRefundAmount(), e.getCurrency()) + " iade edildi: " + shares + ". " + BANK_NOTE;
    }

    /** {subject, body} of one payer's own message; the first body line is the push text. */
    static String[] payerText(OrderEvent e, OrderEvent.PayerRefund p) {
        String body = "Payınızdan " + amount(p.amount(), e.getCurrency()) + " iade edildi. " + BANK_NOTE
                + "\nSipariş no: " + e.getOrderId();
        return new String[]{PAYER_SUBJECT, body};
    }
}
