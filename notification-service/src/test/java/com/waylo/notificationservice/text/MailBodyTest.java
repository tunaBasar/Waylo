package com.waylo.notificationservice.text;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class MailBodyTest {

    @Test
    void plainLinesStayOneParagraphAndAreEscaped() {
        assertThat(MailBody.toHtml("Line <1>\nLine 2")).contains("Line &lt;1&gt;<br>Line 2").doesNotContain("<1>");
    }

    @Test
    void labelAndAddressBecomeAButtonWithTheLabelAsText() {
        String html = MailBody.toHtml("Siparişinizi görün: http://localhost:3000/orders");
        assertThat(html).contains(">Siparişinizi görün</a>").contains("href=\"http://localhost:3000/orders\"").contains("bgcolor=\"#0f766e\"");
        assertThat(html).doesNotContain(">http://localhost:3000/orders<");
    }

    @Test
    void subjectIsTheHeadlineAndTheRepeatingFirstSentenceIsDropped() {
        String html = MailBody.toHtml("Siparişiniz onaylandı. Sipariş no: 3f2b8a10-1111-2222-3333-444455556666\nToplam: 1.200,00 TL", "Siparişiniz onaylandı");
        assertThat(html).startsWith("<h2").contains(">Siparişiniz onaylandı</h2>");
        assertThat(html).contains("Sipariş no: #3f2b8a10").doesNotContain("3f2b8a10-").doesNotContain("Siparişiniz onaylandı. ");
        assertThat(html).contains("<strong>Toplam: 1.200,00 TL</strong>");
    }

    @Test
    void theMainLinkIsAButtonAboveTheOtherLinksAndAddressesKeepTheirFullId() {
        String id = "3f2b8a10-1111-2222-3333-444455556666";
        String html = MailBody.toHtml("Order no: " + id + "\nPre-contract form: http://x.test/orders/" + id + "/sozlesme\nView your order: http://x.test/orders\nInvoice: Company");
        int button = html.indexOf(">View your order</a>");
        int plain = html.indexOf(">Pre-contract form</a>");
        assertThat(button).isPositive();
        assertThat(plain).isGreaterThan(button);
        assertThat(html).contains("href=\"http://x.test/orders/" + id + "/sozlesme\"");
    }

    @Test
    void dashLinesWithIndentedDetailsBecomeAListItem() {
        String html = MailBody.toHtml("Siparişiniz onaylandı.\n- Otel, 2 gece\n  Satıcı: X\n- Araç\nToplam: 1.200,00 TL");
        assertThat(html).contains("<ul").contains("Otel, 2 gece<br>Satıcı: X</li>").contains("Araç</li>").contains("Toplam: 1.200,00 TL</strong></p>");
    }

    @Test
    void anyOtherAddressIsLinkedAndPunctuationStaysOutside() {
        assertThat(MailBody.toHtml("Bakın https://waylo.test/a?x=1&y=2."))
                .contains("href=\"https://waylo.test/a?x=1&amp;y=2\"").contains("</a>.");
    }

    @Test
    void onlyOurOwnSiteBecomesALinkOrAButton() {
        // abuse check 01.01.2027: a customer writes a phishing address into a support message that the mail quotes
        String body = "Destek yanıtı: Lütfen https://evil.example/odeme adresine girin.\nKendi bağlantı: https://evil.example/x\n"
                + "Talebinizi görün: https://waylo.com.tr/support/1";
        String html = MailBody.toHtml(body, null, "https://waylo.com.tr");
        assertThat(html).doesNotContain("href=\"https://evil.example").contains("https://evil.example/odeme");
        assertThat(html).contains("href=\"https://waylo.com.tr/support/1\"");
        // a lookalike host is not ours
        assertThat(MailBody.toHtml("Bakın: https://waylo.com.tr.evil.example/a", null, "https://waylo.com.tr"))
                .doesNotContain("href=");
        // without an own site nothing changes (old callers)
        assertThat(MailBody.toHtml("Bakın: https://evil.example/a")).contains("href=\"https://evil.example/a\"");
    }
}
