package com.waylo.busservice.service;

import com.waylo.busservice.exception.BusinessRuleException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PetRulesTest {

    @Test
    void blankClearsLinksAreRefused() {
        assertThat(PetRules.clean("   ")).isNull();
        assertThat(PetRules.clean(" Küçük hayvan kafeste,  kucakta ")).isEqualTo("Küçük hayvan kafeste, kucakta");
        assertThatThrownBy(() -> PetRules.clean("www.firma.com")).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> PetRules.clean("x".repeat(301))).isInstanceOf(BusinessRuleException.class);
    }
}
