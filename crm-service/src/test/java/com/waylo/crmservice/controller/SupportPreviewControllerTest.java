package com.waylo.crmservice.controller;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class SupportPreviewControllerTest {
    @Test void firstSentenceStopsAtTheEndOfTheSentenceOrLine() {
        assertThat(SupportPreviewController.firstSentence("Merhaba Tuna. Otele sorduk.")).isEqualTo("Merhaba Tuna.");
        assertThat(SupportPreviewController.firstSentence("Saat 18.00 gibi dönüş yaparız\nİyi günler")).isEqualTo("Saat 18.00 gibi dönüş yaparız");
        assertThat(SupportPreviewController.firstSentence("  ")).isNull();
        String longOne = "kelime ".repeat(40).strip();
        String cut = SupportPreviewController.firstSentence(longOne);
        assertThat(cut).endsWith("…");
        assertThat(cut.length()).isLessThanOrEqualTo(SupportPreviewController.MAX + 1);
    }
}
