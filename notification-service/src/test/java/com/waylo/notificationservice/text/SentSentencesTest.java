package com.waylo.notificationservice.text;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * hog 31.12: the ready-made Turkish sentences other services put into customer mails (cancelRuleText, cancelReason) are read
 * here from their source, so that a reworded Turkish sentence breaks this build instead of silently sending Turkish to an
 * English reader. When this fails: add the new sentence to mail-en.json or ReadyText (same English as web en.json).
 */
class SentSentencesTest {

    private static final Path ROOT = Path.of("..");
    private static final String PB = "package-booking-service/src/main/java/com/waylo/packagebookingservice/";
    private static final Pattern LITERAL = Pattern.compile("\"((?:[^\"\\\\]|\\\\.)*)\"");

    private static String source(String path) throws IOException {
        return Files.readString(ROOT.resolve(path));
    }

    /** Body of a static method from its signature up to the first line that is only "    }". */
    private static String method(String src, String signature) {
        int from = src.indexOf(signature);
        assertThat(from).as("method " + signature).isNotNegative();
        int to = src.indexOf("\n    }\n", from);
        return src.substring(from, to);
    }

    /** A String constant built from literals: NAME = "a" + "b"; */
    private static String constant(String src, String name) {
        Matcher m = Pattern.compile("String " + name + "\\s*=((?:\\s*\\+?\\s*\"(?:[^\"\\\\]|\\\\.)*\")+)\\s*;").matcher(src);
        assertThat(m.find()).as("constant " + name).isTrue();
        StringBuilder sb = new StringBuilder();
        Matcher l = LITERAL.matcher(m.group(1));
        while (l.find()) sb.append(unescape(l.group(1)));
        return sb.toString();
    }

    private static String unescape(String s) {
        return s.replace("\\n", "\n").replace("\\\"", "\"").replace("\\\\", "\\");
    }

    private static void english(String turkish) {
        String en = ReadyText.of(turkish, MailText.EN);
        assertThat(en).as("no English for: " + turkish).isNotEqualTo(turkish.trim());
        assertThat(ReadyText.of(turkish, MailText.TR)).isEqualTo(turkish.trim());
    }

    @Test
    void cancelRuleTextSentences() throws IOException {
        String body = method(source(PB + "service/OrderServiceImpl.java"), "static String cancelRuleText(");
        List<String> fixed = new ArrayList<>();
        Matcher m = Pattern.compile("return \"((?:[^\"\\\\]|\\\\.)*)\";").matcher(body);
        while (m.find()) fixed.add(unescape(m.group(1)));
        assertThat(fixed).hasSizeGreaterThanOrEqualTo(4);
        fixed.forEach(SentSentencesTest::english);
        // built sentences: the fixed parts must still be the ones ReadyText recognises
        assertThat(body).contains("\" gün sonuna kadar ücretsiz iptal\"", "\" saatine kadar ücretsiz iptal\"",
                "\"Başlangıçtan \"", "\" saat öncesine kadar ücretsiz iptal\"");
        english("02.01.2027 gün sonuna kadar ücretsiz iptal");
        english("02.01.2027 10:00 saatine kadar ücretsiz iptal");
        english("Başlangıçtan 48 saat öncesine kadar ücretsiz iptal");
        // orders written before 01.01.2027 keep the old sentence
        english("Başlangıca 48 saat kalaya kadar ücretsiz iptal");
    }

    @Test
    void ticketFailureSentences() throws IOException {
        String body = method(source(PB + "service/OrderServiceImpl.java"), "static String ticketFailureText(");
        assertThat(body).contains("return \"Bilet kesilemedi: \" + reason + \". Ödemeniz iade edildi.\";");
        Matcher m = Pattern.compile("->\\s*\"((?:[^\"\\\\]|\\\\.)*)\"").matcher(body);
        int n = 0;
        while (m.find()) {
            english("Bilet kesilemedi: " + unescape(m.group(1)) + ". Ödemeniz iade edildi.");
            n++;
        }
        assertThat(n).isGreaterThanOrEqualTo(6);
    }

    @Test
    void fixedReasonConstants() throws IOException {
        String licence = source(PB + "service/CarLicenceRefundService.java");
        english(constant(licence, "DEADLINE_TEXT"));
        english(constant(licence, "CHECK_FAILED_TEXT"));
        english(constant(source(PB + "service/DuffelItemCancelService.java"), "AIRLINE_CREDITS_TEXT"));
        english(constant(source(PB + "listener/FlightCancelledListener.java"), "REASON"));
    }

    @Test
    void busAndTourCancellationFrames() throws IOException {
        String bus = source("bus-service/src/main/java/com/waylo/busservice/service/TripCancellationService.java");
        assertThat(bus).contains("\"Otobüs firması\"", "\" seferini iptal etti, ödemeniz iade edildi.\"", "\"\\nFirmanın açıklaması: \"");
        english("Otobüs firması 05.01.2027 09:30 seferini iptal etti, ödemeniz iade edildi.\nFirmanın açıklaması: yol kapalı");
        String tour = source(PB + "tour/TourDepartureCancelService.java");
        assertThat(tour).contains("\" bu turu iptal etti: \"");
        assertThat(ReadyText.of("Kapadokya Turizm bu turu iptal etti: Yeterli katılımcı olmadı.", MailText.EN))
                .isEqualTo("Kapadokya Turizm cancelled this tour: Yeterli katılımcı olmadı.");
    }

    @Test
    void busAndFlightDescriptionFrames() throws IOException {
        String pb = source(PB + "service/OrderServiceImpl.java");
        assertThat(method(pb, "static String busDescription(")).contains("\", koltuk \"", "\", biniş \"", "\", %02d.%02d.%d %02d:%02d\"");
        assertThat(method(pb, "static String flightDescription(")).contains("\", koltuk \"", "\"dd.MM.yyyy HH:mm\"");
        assertThat(CountWords.of("İstanbul - Ankara, 02.01.2027 02:14, biniş Esenler Otogarı, koltuk 13, 14", MailText.EN))
                .isEqualTo("İstanbul - Ankara, 02/01/2027 02:14, boarding at Esenler Otogarı, seats 13, 14");
        assertThat(CountWords.of("TK123 IST-AYT, 05.01.2027 09:30, koltuk 12A", MailText.EN)).isEqualTo("TK123 IST-AYT, 05/01/2027 09:30, seat 12A");
    }

    @Test
    void carDescriptionFrame() throws IOException {
        assertThat(source("car-rental-service/src/main/java/com/waylo/carrentalservice/domain/Vehicle.java")).contains("\" veya benzeri\"");
        String body = method(source(PB + "service/OrderServiceImpl.java"), "static String carCategoryLabel(");
        Matcher m = Pattern.compile("->\\s*\"([^\"]*)\"").matcher(body);
        while (m.find()) {
            String tr = "Fiat Egea veya benzeri (" + m.group(1) + ", Manuel), 2 gün";
            assertThat(CountWords.of(tr, MailText.EN)).as(tr).startsWith("Fiat Egea or similar (").endsWith(", Manual), 2 days");
        }
        assertThat(source(PB + "service/OrderServiceImpl.java")).contains("? \"Otomatik\" : \"Manuel\"");
    }

    @Test
    void tourDescriptionFrame() throws IOException {
        String body = method(source(PB + "tour/TourHoldService.java"), "static String description(");
        assertThat(body).contains("\" yetişkin\"", "\" çocuk\"", "\"%02d.%02d.%d %02d:%02d\"");
        assertThat(CountWords.of("Kapadokya Balon Turu, 10.01.2027 05:30, 2 yetişkin, 1 çocuk", MailText.EN))
                .isEqualTo("Kapadokya Balon Turu, 10/01/2027 05:30, 2 adults, 1 child");
    }
}
