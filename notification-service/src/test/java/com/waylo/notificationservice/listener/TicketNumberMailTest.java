package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.text.MailText;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Live run 31.12: a Duffel test order's "1", "2" are no ticket numbers; only real 13 digit numbers, else TEST in test mode. */
class TicketNumberMailTest {

    @Test
    void onlyRealNumbersAndTestInTestMode() {
        assertThat(OrderEventListener.eTicketLine(List.of("1", "2"), true, MailText.TR)).isEqualTo("E-bilet no: TEST");
        assertThat(OrderEventListener.eTicketLine(List.of("1", "2"), true, MailText.EN)).isEqualTo("E-ticket no: TEST");
        assertThat(OrderEventListener.eTicketLine(List.of("1", "2"), false, MailText.TR)).isNull();
        assertThat(OrderEventListener.eTicketLine(List.of("235-1234567890", "2351234567890", "1"), false, MailText.TR))
                .isEqualTo("E-bilet no: 2351234567890");
        assertThat(OrderEventListener.eTicketLine(null, true, MailText.TR)).isEqualTo("E-bilet no: TEST");
        assertThat(OrderEventListener.eTicketLine(List.of(), false, MailText.TR)).isNull();
    }
}
