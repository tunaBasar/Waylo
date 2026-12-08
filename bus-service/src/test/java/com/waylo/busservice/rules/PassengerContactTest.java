package com.waylo.busservice.rules;

import com.waylo.busservice.exception.BusinessRuleException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** BUS-COMPLIANCE-CONTRACT.md section 3.1 contact and 3.2 consent. */
class PassengerContactTest {

    private static String code(Throwable e) { return ((BusinessRuleException) e).getRuleCode(); }

    @Test
    void consentIsRequired() {
        for (Boolean consent : new Boolean[]{null, false}) {
            assertThatThrownBy(() -> PassengerContact.validate("+90 532 000 00 00", "a@b.co", consent))
                    .isInstanceOf(BusinessRuleException.class)
                    .satisfies(e -> assertThat(code(e)).isEqualTo("KVKK_CONSENT_REQUIRED"));
        }
    }

    @Test
    void validContactIsTrimmed() {
        PassengerContact.Contact c = PassengerContact.validate(" 0532 000 00 00 ", " a@b.co ", true);
        assertThat(c.phone()).isEqualTo("0532 000 00 00");
        assertThat(c.email()).isEqualTo("a@b.co");
    }

    @Test
    void missingOrMalformedContactIsRejected() {
        String[][] bad = {{null, "a@b.co"}, {"12", "a@b.co"}, {"telefon yok", "a@b.co"}, {"05320000000", null},
                {"05320000000", "eposta"}};
        for (String[] b : bad) {
            assertThatThrownBy(() -> PassengerContact.validate(b[0], b[1], true))
                    .isInstanceOf(BusinessRuleException.class)
                    .satisfies(e -> assertThat(code(e)).isEqualTo("INVALID_CONTACT"));
        }
    }
}
