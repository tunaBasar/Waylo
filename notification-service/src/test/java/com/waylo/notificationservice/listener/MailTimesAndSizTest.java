package com.waylo.notificationservice.listener;

import com.waylo.notificationservice.event.FriendEvent;
import com.waylo.notificationservice.event.OrderEvent;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/** PERSONA-FIXES 12.4 and 12.5: times printed as Turkish dates whatever the producer sent, texts in "siz". */
class MailTimesAndSizTest {

    @Test
    void numericInstantsAreReadAsSecondsWithNanosOrMilliseconds() {
        // 1798775945.069197000 = 2027-01-01T03:59:05Z = 06:59 Istanbul (the value seen in the live check)
        assertThat(OrderEventListener.when("1798775945.069197000")).isEqualTo("01.01.2027 06:59");
        assertThat(OrderEventListener.when("1798775945069")).isEqualTo("01.01.2027 06:59");
        assertThat(OrderEventListener.when("1798775945")).isEqualTo("01.01.2027 06:59");
        assertThat(OrderEventListener.when("2027-01-01T03:59:05.069197Z")).isEqualTo("01.01.2027 06:59");
        assertThat(OrderEventListener.when("2027-01-20")).isEqualTo("20.01.2027");
        assertThat(OrderEventListener.until("1798775945.069197000")).isEqualTo("01.01.2027 06:59 saatine kadar");
    }

    @Test
    void splitInviteWithANumericDeadlineSaysTheDateInSiz() {
        OrderEvent e = new OrderEvent();
        e.setEventType("SPLIT_INVITED");
        e.setOwnerDisplayName("Gamze Ö.");
        e.setShareAmount(new BigDecimal("7625.00"));
        e.setCurrency("TRY");
        e.setDeadlineAt("1798775945.069197000");

        String body = SplitTexts.build(e, null)[1];

        assertThat(body).isEqualTo("Gamze Ö. hesabı sizinle bölüşmek istiyor: payınız 7.625,00 TL, son gün 01.01.2027 06:59 saatine kadar.");
        assertThat(body).doesNotContain("1798775945");
    }

    @Test
    void everySplitTextIsSizAndNamesSeyahatlerim() {
        for (String type : new String[]{"SPLIT_INVITED", "SPLIT_SHARE_DECLINED", "SPLIT_CONSENT_CODE", "SPLIT_COMPLETED", "SPLIT_EXPIRED"}) {
            OrderEvent e = new OrderEvent();
            e.setEventType(type);
            e.setShareAmount(BigDecimal.TEN);
            e.setConsentCode("123456");
            String[] t = SplitTexts.build(e, "https://w.test");
            assertThat(t[1]).as(type).doesNotContainPattern("(?U)\\b(sen|senin|seninle|payın|siparişin|edebilirsin|Siparişlerim)\\b")
                    .doesNotContain(" ,").doesNotContain(" !");
        }
        OrderEvent done = new OrderEvent();
        done.setEventType("SPLIT_COMPLETED");
        assertThat(SplitTexts.build(done, null)[1]).contains("Seyahatlerim sayfasında");
    }

    @Test
    void friendRequestTextsAreSiz() {
        FriendEvent e = new FriendEvent();
        e.setEventType("FRIEND_REQUESTED");
        e.setActorDisplayName(" Ece K. ");
        assertThat(FriendEventListener.text(e, null)[1]).isEqualTo("Ece K. size arkadaşlık isteği gönderdi. Kabul etmek için Waylo'da Arkadaşlar sayfasını açın.");
        e.setEventType("FRIEND_ACCEPTED");
        assertThat(FriendEventListener.text(e, null)).containsExactly("Arkadaşlık isteğiniz kabul edildi",
                "Ece K. arkadaşlık isteğinizi kabul etti. Artık hesabı birlikte bölüşebilirsiniz.");
    }
}
