package com.waylo.hotelservice.pets;

import com.waylo.hotelservice.amenity.AmenityValidationException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PetRuleControllerTest {

    @Test
    void cleanKeepsStatedFactsAndEmptiesBlanks() {
        var r = PetRuleController.clean(new PetRuleController.PetRule(10, "  Köpek,  kedi ", new BigDecimal("250"), " ", null));
        assertThat(r.maxKg()).isEqualTo(10);
        assertThat(r.kinds()).isEqualTo("Köpek, kedi");
        assertThat(r.feePerNight()).isEqualByComparingTo("250.00");
        assertThat(r.rooms()).isNull();
        assertThat(PetRuleController.clean(null).maxKg()).isNull();
    }

    @Test
    void yokMeansNoPets() {
        assertThat(PetRuleController.refused(new PetRuleController.PetRule(null, "Yok", null, null, null))).isTrue();
        assertThat(PetRuleController.refused(new PetRuleController.PetRule(5, "Köpek", null, null, null))).isFalse();
    }

    @Test
    void cleanRefusesOutOfRangeAndLinks() {
        assertThatThrownBy(() -> PetRuleController.clean(new PetRuleController.PetRule(0, null, null, null, null)))
                .isInstanceOf(AmenityValidationException.class);
        assertThatThrownBy(() -> PetRuleController.clean(new PetRuleController.PetRule(null, null, new BigDecimal("-1"), null, null)))
                .isInstanceOf(AmenityValidationException.class);
        assertThatThrownBy(() -> PetRuleController.clean(new PetRuleController.PetRule(null, "bkz. https://x.y", null, null, null)))
                .isInstanceOf(AmenityValidationException.class);
    }
}
