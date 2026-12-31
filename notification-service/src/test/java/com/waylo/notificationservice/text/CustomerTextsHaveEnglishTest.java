package com.waylo.notificationservice.text;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * DECISIONS-3112 9.3 step 5: lists every customer mail and push text that has no English entry, and every English entry
 * whose placeholders differ from its Turkish key. Texts are found in the code (t.t("...") and the subject constants of
 * the customer listeners) and in the mail templates (t.t('...') and the layout taglines). A new customer text without
 * English makes this test fail with the list; company and operations mails stay Turkish and are not scanned.
 */
class CustomerTextsHaveEnglishTest {

    static final List<String> CUSTOMER_SOURCES = List.of(
            "listener/OrderEventListener.java", "listener/SplitTexts.java", "listener/SplitRefundTexts.java",
            "listener/PriceAlertEventListener.java", "listener/SupportEventListener.java", "listener/FriendEventListener.java",
            "listener/FlightEventListener.java", "listener/BookingEventListener.java", "listener/PartnerDecisionListener.java",
            "listener/CarReturnMailText.java", "listener/OrderInvoiceMail.java", "listener/GroupRequestEventListener.java",
            "service/EmailServiceImpl.java");

    static final Path MAIN = Path.of("src/main/java/com/waylo/notificationservice");
    static final Path TEMPLATES = Path.of("src/main/resources/templates");

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{(\\w+)}");

    static Set<String> customerTexts() throws IOException {
        Set<String> keys = new LinkedHashSet<>();
        for (String f : CUSTOMER_SOURCES) {
            String s = Files.readString(MAIN.resolve(f), StandardCharsets.UTF_8);
            collect(keys, s, "t\\.t\\(\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
            collect(keys, s, "static final String (?:\\w*SUBJECT|BANK_NOTE|HINT|NOTICE) = \"((?:[^\"\\\\]|\\\\.)*)\"");
            collect(keys, s, "sendCustomerEmail\\([^\"]*\"([^\"]*)\",\\s*\"([^\"]*)\"\\)");
            if (f.endsWith("EmailServiceImpl.java")) collect(keys, s, "(?:subject|intro) = \"((?:[^\"\\\\]|\\\\.)*)\"");
        }
        try (Stream<Path> files = Files.list(TEMPLATES)) {
            for (Path p : files.toList()) {
                String s = Files.readString(p, StandardCharsets.UTF_8).replaceAll("(?s)<!--.*?-->", "");
                Matcher m = Pattern.compile("t\\.t\\('((?:[^']|'')*)'").matcher(s);
                while (m.find()) keys.add(m.group(1).replace("''", "'"));
                Matcher tag = Pattern.compile("shell\\('((?:[^']|'')*)'").matcher(s);
                while (tag.find()) keys.add(tag.group(1).replace("''", "'"));
            }
        }
        return keys;
    }

    private static void collect(Set<String> keys, String source, String regex) {
        Matcher m = Pattern.compile(regex).matcher(source);
        while (m.find()) {
            for (int g = 1; g <= m.groupCount(); g++) {
                if (m.group(g) != null) keys.add(m.group(g).replace("\\\"", "\"").replace("\\n", "\n"));
            }
        }
    }

    static Set<String> placeholders(String text) {
        Set<String> out = new TreeSet<>();
        Matcher m = PLACEHOLDER.matcher(text);
        while (m.find()) out.add(m.group(1));
        return out;
    }

    @Test
    void everyCustomerTextHasEnglish() throws IOException {
        Set<String> keys = customerTexts();
        assertThat(keys).as("the scan finds the texts").hasSizeGreaterThan(100);
        Map<String, String> en = MailText.englishDictionary();
        List<String> missing = new ArrayList<>();
        for (String k : keys) {
            String v = en.get(k);
            if (v == null || v.isBlank()) missing.add(k);
        }
        assertThat(missing).as("customer texts without an English entry in i18n/mail-en.json").isEmpty();
    }

    @Test
    void placeholdersAreTheSameInBothLanguages() {
        List<String> differ = new ArrayList<>();
        for (var e : MailText.englishDictionary().entrySet()) {
            if (!placeholders(e.getKey()).equals(placeholders(e.getValue()))) differ.add(e.getKey() + " -> " + e.getValue());
        }
        assertThat(differ).as("entries whose placeholders differ").isEmpty();
    }

    @Test
    void noInternalWordsAndNoEmDashInTheEnglish() {
        for (String v : MailText.englishDictionary().values()) {
            assertThat(v).doesNotContain("—").doesNotContain("null").doesNotContain("payload");
        }
    }
}
