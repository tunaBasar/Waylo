package com.waylo.busservice.rules;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

class GuardianRuleTest {

    private static final LocalDate DAY = LocalDate.of(2027, 7, 15);

    @Test
    void eighteenthBirthdayOnTheDepartureDayIsAdult() {
        assertThat(GuardianRule.needsGuardian(LocalDate.of(2009, 7, 15), DAY)).isFalse();
        assertThat(GuardianRule.needsGuardian(LocalDate.of(2009, 7, 16), DAY)).isTrue();
        assertThat(GuardianRule.ageOn(LocalDate.of(2009, 7, 16), DAY)).isEqualTo(17);
    }

    @Test
    void leapDayBirthdayTurnsOnFirstMarch() {
        LocalDate born = LocalDate.of(2008, 2, 29);
        assertThat(GuardianRule.needsGuardian(born, LocalDate.of(2026, 2, 28))).isTrue();
        assertThat(GuardianRule.needsGuardian(born, LocalDate.of(2026, 3, 1))).isFalse();
    }

    @Test
    void impossibleDates() {
        assertThat(GuardianRule.impossible(null, DAY)).isTrue();
        assertThat(GuardianRule.impossible(DAY.plusDays(1), DAY)).isTrue();
        assertThat(GuardianRule.impossible(DAY.minusYears(121), DAY)).isTrue();
        assertThat(GuardianRule.impossible(DAY, DAY)).isFalse();
        assertThat(GuardianRule.impossible(DAY.minusYears(120), DAY)).isFalse();
    }
}
