package com.waylo.notificationservice.text;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class MailBodyTest {

    @Test
    void plainLinesStayOneParagraphAndAreEscaped() {
        assertThat(MailBody.toHtml("Line <1>\nLine 2")).contains("Line &lt;1&gt;<br>Line 2").doesNotContain("<1>");
    }

    @Test
    void labelAndAddressBecomeALinkWithTheLabelAsText() {
        String html = MailBody.toHtml("Siparişinizi görmek için: http://localhost:3000/orders");
        assertThat(html).contains(">Siparişinizi görmek için</a>").contains("href=\"http://localhost:3000/orders\"");
        assertThat(html).doesNotContain(">http://localhost:3000/orders<");
    }

    @Test
    void dashLinesWithIndentedDetailsBecomeAListItem() {
        String html = MailBody.toHtml("Siparişiniz onaylandı.\n- Otel, 2 gece\n  Satıcı: X\n- Araç\nToplam: 1.200,00 TL");
        assertThat(html).contains("<ul").contains("Otel, 2 gece<br>Satıcı: X</li>").contains("Araç</li>").contains("Toplam: 1.200,00 TL</p>");
    }

    @Test
    void anyOtherAddressIsLinkedAndPunctuationStaysOutside() {
        assertThat(MailBody.toHtml("Bakın https://waylo.test/a?x=1&y=2."))
                .contains("href=\"https://waylo.test/a?x=1&amp;y=2\"").contains("</a>.");
    }
}
