package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.text.MailText;

/** s5-kurumsal-3: the lines only the "Muhasebeye gönder" mail carries (D132). */
final class AccountingMailLines {

    private AccountingMailLines() { }

    /** "Masraf ya da proje kodu: PRJ-2027-014" after the intro, empty without a code. */
    static String costCode(OrderEvent e, MailText t) {
        String code = e.getCostCode();
        if (code == null || code.isBlank()) return "";
        return "\n\n" + t.t("Masraf ya da proje kodu: {code}", "code", code.strip().replaceAll("\\s+", " "));
    }
}
