package com.waylo.carrentalservice.pets;

import com.waylo.carrentalservice.exception.BusinessRuleException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CarPetRuleControllerTest {

    @Test
    void blankClearsAndTextIsTrimmed() {
        assertThat(CarPetRuleController.clean("  ")).isNull();
        assertThat(CarPetRuleController.clean(null)).isNull();
        assertThat(CarPetRuleController.clean(" Taşıma kabında,  temizlik ücreti 500 TL ")).isEqualTo("Taşıma kabında, temizlik ücreti 500 TL");
    }

    @Test
    void longTextAndLinksAreRefused() {
        assertThatThrownBy(() -> CarPetRuleController.clean("x".repeat(301))).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> CarPetRuleController.clean("<b>ok</b>")).isInstanceOf(BusinessRuleException.class);
    }
}
