package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.exception.InvalidIdentityException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PassengerIdentityTest {

    @Test
    void masksTcknAndPassportLikeBusService() {
        assertThat(PassengerIdentity.mask("TCKN", "10000000146")).isEqualTo("*******0146");
        assertThat(PassengerIdentity.mask("PASSPORT", "AB12345678")).isEqualTo("****5678");
        assertThat(PassengerIdentity.mask(null, null)).isNull();
    }

    @Test
    void normalizeKeepsTheCallersPrefixAndNeverTheValue() {
        String tckn = BusPassengerIdentityTest.tckn("123456789");
        assertThat(PassengerIdentity.normalize("x: ", "TCKN", " " + tckn + " ", "DE"))
                .isEqualTo(new PassengerIdentity.Identity("TCKN", tckn, null));
        assertThatThrownBy(() -> PassengerIdentity.normalize("Item 3 (flight passenger): ", "VISA", "AB12345", null))
                .isInstanceOfSatisfying(InvalidIdentityException.class, e -> {
                    assertThat(e.getCode()).isEqualTo("INVALID_IDENTITY");
                    assertThat(e.getMessage()).startsWith("Item 3").doesNotContain("AB12345");
                });
    }
}
