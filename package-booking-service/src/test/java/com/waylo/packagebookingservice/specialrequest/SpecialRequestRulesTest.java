package com.waylo.packagebookingservice.specialrequest;

import com.waylo.packagebookingservice.exception.BusinessRuleException;
import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SpecialRequestRulesTest {

    @Test
    void trimsAndKeepsPlainText() {
        assertThat(SpecialRequestRules.text("  Bebek yatağı rica ediyoruz. Geç giriş, saat 23.30  ", 500, "x"))
                .isEqualTo("Bebek yatağı rica ediyoruz. Geç giriş, saat 23.30");
        assertThat(SpecialRequestRules.text("   ", 500, "x")).isNull();
        assertThat(SpecialRequestRules.text(null, 500, "x")).isNull();
        assertThat(SpecialRequestRules.text("1.5 yaşında bebeğimiz var", 500, "x")).isNotNull();
    }

    @Test
    void rejectsLongHtmlAndLinks() {
        for (String bad : List.of("a".repeat(501), "<b>x</b>", "bak https://x.y", "www.ornek", "bakınız ornek.com",
                "ftp://host", "site: kampanya.xyz")) {
            assertThatThrownBy(() -> SpecialRequestRules.text(bad, 500, "Special request"))
                    .isInstanceOf(BusinessRuleException.class)
                    .satisfies(e -> assertThat(((BusinessRuleException) e).getRuleCode()).isEqualTo("SPECIAL_REQUEST_INVALID"))
                    .satisfies(e -> assertThat(e.getMessage()).doesNotContain(bad.length() > 20 ? bad.substring(0, 20) : bad));
        }
    }

    @Test
    void guestNamesPerRoomWithLimits() {
        assertThat(SpecialRequestRules.guestNames(List.of(List.of(" Ayşe  Yılmaz ", ""), List.of("Can O'Neil")), new int[] {1, 2}))
                .containsExactly(List.of("Ayşe Yılmaz"), List.of("Can O'Neil"));
        assertThat(SpecialRequestRules.guestNames(List.of(Arrays.asList("", null)), new int[] {1})).isNull();
        assertThatThrownBy(() -> SpecialRequestRules.guestNames(List.of(List.of("A1")), new int[] {3})).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> SpecialRequestRules.guestNames(List.of(List.of("Ali Veli", "Ece Su")), new int[] {1}))
                .isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> SpecialRequestRules.guestNames(List.of(List.of(), List.of()), new int[] {3}))
                .isInstanceOf(BusinessRuleException.class);
        assertThat(SpecialRequestRules.namesLine("Ayşe Yılmaz", List.of(List.of(), List.of("Ali Veli"), List.of("Ece Su"))))
                .isEqualTo("1. oda: Ayşe Yılmaz; 2. oda: Ali Veli; 3. oda: Ece Su");
        assertThat(SpecialRequestRules.namesLine("Ayşe Yılmaz", List.of(List.of("Can Yılmaz")))).isEqualTo("Ayşe Yılmaz, Can Yılmaz");
    }
}
