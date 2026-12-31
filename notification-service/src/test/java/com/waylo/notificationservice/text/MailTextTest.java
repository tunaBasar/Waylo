package com.waylo.notificationservice.text;

import com.waylo.notificationservice.client.AuthUserClient;
import com.waylo.notificationservice.service.RecipientLanguage;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** DECISIONS-3112 9.3: the text helper and the recipient language. */
class MailTextTest {

    @Test
    void languageChoice() {
        assertThat(MailText.of("en")).isSameAs(MailText.EN);
        assertThat(MailText.of("EN-gb")).isSameAs(MailText.EN);
        assertThat(MailText.of("tr")).isSameAs(MailText.TR);
        assertThat(MailText.of(null)).isSameAs(MailText.TR);
        assertThat(MailText.of("")).isSameAs(MailText.TR);
        assertThat(MailText.of("de")).isSameAs(MailText.TR);
        assertThat(MailText.EN.stored()).isEqualTo("en");
        assertThat(MailText.TR.stored()).isNull();
    }

    @Test
    void englishEntryPlaceholdersAndTurkishFallback() {
        assertThat(MailText.TR.t("Sipariş no: {orderId}", "orderId", "42")).isEqualTo("Sipariş no: 42");
        assertThat(MailText.EN.t("Sipariş no: {orderId}", "orderId", "42")).isEqualTo("Order no: 42");
        // a text without an English entry stays Turkish, a missing value stays visible
        assertThat(MailText.EN.t("Henüz çevrilmemiş {x} metin", "x", "bir")).isEqualTo("Henüz çevrilmemiş bir metin");
        assertThat(MailText.EN.t("Sipariş no: {orderId}")).isEqualTo("Order no: {orderId}");
        // a value with $ or \ is inserted as it is
        assertThat(MailText.EN.t("Toplam: {amount}", "amount", "$1\\2")).isEqualTo("Total: $1\\2");
    }

    @Test
    void amountsAndDatesInTheFormatOfTheLanguage() {
        BigDecimal v = new BigDecimal("5280");
        assertThat(MailText.TR.money(v, "TRY")).isEqualTo("5.280,00 TL");
        assertThat(MailText.EN.money(v, "TRY")).isEqualTo("₺5,280.00");
        assertThat(MailText.EN.money(v, "EUR")).isEqualTo("5,280.00 EUR");
        assertThat(MailText.TR.lira(v, "TRY")).isEqualTo("₺5.280,00");
        assertThat(MailText.EN.lira(v, "TRY")).isEqualTo("₺5,280.00");
        LocalDate d = LocalDate.of(2027, 1, 5);
        assertThat(d.format(MailText.TR.date())).isEqualTo("05.01.2027");
        assertThat(d.format(MailText.EN.date())).isEqualTo("05/01/2027");
        assertThat(MailText.TR.dayMonth().format(d)).isEqualTo("5 Ocak");
        assertThat(MailText.EN.dayMonth().format(d)).isEqualTo("5 January");
    }

    @Test
    void noAnswerOrAnErrorMeansTurkish() {
        AuthUserClient client = mock(AuthUserClient.class);
        UUID en = UUID.randomUUID(), none = UUID.randomUUID(), broken = UUID.randomUUID();
        when(client.language(en)).thenReturn(new AuthUserClient.UserLanguage(en, "en"));
        when(client.language(none)).thenReturn(new AuthUserClient.UserLanguage(none, null));
        when(client.language(broken)).thenThrow(new IllegalStateException("auth down"));
        RecipientLanguage languages = new RecipientLanguage(client);
        assertThat(languages.of(en)).isSameAs(MailText.EN);
        assertThat(languages.of(none)).isSameAs(MailText.TR);
        assertThat(languages.of(broken)).isSameAs(MailText.TR);
        assertThat(languages.of(null)).isSameAs(MailText.TR);
        assertThat(RecipientLanguage.of(null, en)).isSameAs(MailText.TR);
        when(client.language(any())).thenReturn(null);
        assertThat(languages.of(UUID.randomUUID())).isSameAs(MailText.TR);
    }
}
