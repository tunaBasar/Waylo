package com.waylo.notificationservice.text;

import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Every ready-made sentence package-booking and bus-service put into cancelRuleText / cancelReason
 * (OrderServiceImpl.cancelRuleText, ticketFailureText, CarLicenceRefundService, DuffelItemCancelService,
 * TripCancellationService.message). English as in frontend/src/locales/en.json; Turkish unchanged.
 */
class ReadyTextTest {

    static Map<String, String> sentences() {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("Havayolunun ücret kurallarına göre iptal ve iade", null);
        m.put("İade edilmez", null);
        m.put("İade edilmez (ücretsiz iptal süresi geçti)", null);
        m.put("Hizmet başlangıcına kadar ücretsiz iptal", null);
        m.put("02.01.2027 gün sonuna kadar ücretsiz iptal", "Free cancellation until the end of 02/01/2027");
        m.put("02.01.2027 10:00 saatine kadar ücretsiz iptal", "Free cancellation until 02/01/2027 10:00");
        m.put("Başlangıçtan 24 saat öncesine kadar ücretsiz iptal", "Free cancellation up to 24 hours before the start");
        m.put("Başlangıca 24 saat kalaya kadar ücretsiz iptal", "Free cancellation up to 24 hours before the start");
        m.put("Başlangıca 1 saat kalaya kadar ücretsiz iptal", "Free cancellation up to 1 hour before the start");
        m.put("Bilet kesilemedi: uçuşun fiyatı değişti. Ödemeniz iade edildi.", "The ticket could not be issued: the fare of the flight changed. Your payment has been refunded.");
        m.put("Bilet kesilemedi: teklifin süresi doldu. Ödemeniz iade edildi.", null);
        m.put("Bilet kesilemedi: uçuşun saatleri değişti. Ödemeniz iade edildi.", null);
        m.put("Bilet kesilemedi: yolcu bilgileri havayolu tarafından kabul edilmedi. Ödemeniz iade edildi.", null);
        m.put("Bilet kesilemedi: havayoluna ödeme şu an yapılamıyor. Ödemeniz iade edildi.", null);
        m.put("Bilet kesilemedi: havayoluna şu an ulaşılamıyor. Ödemeniz iade edildi.", null);
        m.put("Ehliyetiniz araç alışından 24 saat öncesine kadar onaylanmadığı için araç kiralamanız "
                + "Waylo tarafından ücretsiz iptal edildi. Ödediğiniz tutarın tamamı iade edilir.", null);
        m.put("Onaylanan ehliyet bilgileriniz bu aracın koşullarını karşılamadığı için araç "
                + "kiralamanız Waylo tarafından ücretsiz iptal edildi. Ödediğiniz tutarın tamamı iade edilir.", null);
        m.put("İade, havayolu kredisi olarak verilir; kod e-postayla gönderilir.", null);
        m.put("Bu bilet çevrim içi iptal edilemiyor. Destek talebi açabilirsiniz.", null);
        m.put("Deniz Turizm 05.01.2027 09:30 seferini iptal etti, ödemeniz iade edildi.",
                "Deniz Turizm cancelled the trip on 05/01/2027 at 09:30, your payment has been refunded.");
        m.put("Otobüs firması 05.01.2027 09:30 seferini iptal etti, ödemeniz iade edildi.\nFirmanın açıklaması: sel",
                "The bus company cancelled the trip on 05/01/2027 at 09:30, your payment has been refunded.\nCompany's explanation: sel");
        return m;
    }

    @Test
    void everySentenceHasEnglishAndTurkishStaysByteForByte() {
        sentences().forEach((tr, expected) -> {
            assertThat(ReadyText.of(tr, MailText.TR)).isEqualTo(tr);
            String en = ReadyText.of(tr, MailText.EN);
            assertThat(en).as(tr).isNotEqualTo(tr).doesNotContain("ğ", "ş", "ı", "İ");
            if (expected != null) assertThat(en).isEqualTo(expected);
        });
    }

    @Test
    void unknownSentenceFallsBackToTurkish() {
        assertThat(ReadyText.of("Bilinmeyen bir cümle", MailText.EN)).isEqualTo("Bilinmeyen bir cümle");
        assertThat(ReadyText.of("Bilet kesilemedi: yeni sebep. Ödemeniz iade edildi.", MailText.EN))
                .isEqualTo("Bilet kesilemedi: yeni sebep. Ödemeniz iade edildi.");
    }
}
