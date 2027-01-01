package com.waylo.notificationservice.text;

import com.waylo.notificationservice.client.HotelArrivalClient;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ArrivalLinesTest {
    @Test void nothingStatedSaysSoAndGuessesNothing() {
        assertThat(ArrivalLines.of(new HotelArrivalClient.Facts(null, null, null, null, null), MailText.TR))
                .containsExactly("Otel giriş saatini belirtmedi, özel istekle sorun.");
    }

    @Test void statedFactsInTurkishAndEnglish() {
        var f = new HotelArrivalClient.Facts("14:00", null, "12:00", "YES", "gecelik 500 TL");
        assertThat(ArrivalLines.of(f, MailText.TR)).containsExactly(
                "Giriş: 14.00 ve sonrası", "Çıkış: en geç 12.00", "Otel ekstralar için depozito alır: gecelik 500 TL");
        assertThat(ArrivalLines.of(f, MailText.EN)).containsExactly(
                "Check-in: from 14:00", "Check-out: by 12:00 at the latest", "The hotel takes a deposit for extras: gecelik 500 TL");
        assertThat(ArrivalLines.of(new HotelArrivalClient.Facts("14:00", "23:00", null, "NO", null), MailText.TR))
                .containsExactly("Giriş: 14.00 ile 23.00 arası", "Otel ekstralar için depozito almaz.");
    }
}
