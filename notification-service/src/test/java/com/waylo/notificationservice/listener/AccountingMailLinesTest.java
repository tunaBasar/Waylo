package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.OrderEvent;
import com.waylo.notificationservice.text.MailText;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** s5-kurumsal-3: the accounting mail names the cost code and every guest per room, never the special request. */
class AccountingMailLinesTest {

    @Test
    void cost_code_line_in_both_languages_and_nothing_without_a_code() {
        OrderEvent e = new OrderEvent();
        assertThat(AccountingMailLines.costCode(e, MailText.TR)).isEmpty();
        e.setCostCode("  PRJ-2027-014 ");
        assertThat(AccountingMailLines.costCode(e, MailText.TR)).isEqualTo("\n\nMasraf ya da proje kodu: PRJ-2027-014");
        assertThat(AccountingMailLines.costCode(e, MailText.EN)).isEqualTo("\n\nCost or project code: PRJ-2027-014");
    }

    @Test
    void guests_per_room_are_printed_and_a_removed_request_is_not() {
        OrderEvent.Item i = new OrderEvent.Item("HOTEL", "Otel", "2027-01-20", "2027-01-22", BigDecimal.TEN, null, null, List.of(), null,
                null, null, null, List.of(), null, null, List.of(), null, null, null, "1. oda: Cem Arslan, Deniz Kaya; 2. oda: Ayşe Yıldız");
        String lines = SpecialRequestMailLines.of(i, MailText.TR);
        assertThat(lines).contains("Misafirler: 1. oda: Cem Arslan, Deniz Kaya; 2. oda: Ayşe Yıldız").doesNotContain("Özel istek");
    }
}
