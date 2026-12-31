package com.waylo.notificationservice.text;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class CountWordsTest {

    @Test
    void countedWordsInEnglishTurkishUnchanged() {
        String tr = "Otel Deniz, 3 gece, 1 oda, 2 yetişkin, 1 çocuk, 1 bebek";
        assertThat(CountWords.of(tr, MailText.TR)).isEqualTo(tr);
        assertThat(CountWords.of(tr, MailText.EN)).isEqualTo("Otel Deniz, 3 nights, 1 room, 2 adults, 1 child, 1 infant");
        assertThat(CountWords.of("2 yolcu, 2 koltuk, 1 araç, 5 gün, 1 kişi, kişi başı", MailText.EN))
                .isEqualTo("2 passengers, 2 seats, 1 car, 5 days, 1 person, per person");
        assertThat(CountWords.of("Kapadokya 2 günlük tur, 3 kişi", MailText.EN)).isEqualTo("Kapadokya 2 günlük tur, 3 people");
        assertThat(CountWords.of(null, MailText.EN)).isNull();
    }
}
