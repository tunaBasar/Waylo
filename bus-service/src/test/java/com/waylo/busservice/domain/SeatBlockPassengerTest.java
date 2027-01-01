package com.waylo.busservice.domain;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** s3-otobus-firmasi-3: one rule for Biniş and the passenger list. */
class SeatBlockPassengerTest {

    @Test
    void nameOrGenderMakesACompanySaleABareBlockIsClosed() {
        SeatBlock k = new SeatBlock();
        assertThat(k.hasPassenger()).isFalse();
        k.passengerName = "  ";
        assertThat(k.hasPassenger()).isFalse();
        k.gender = Gender.FEMALE;
        assertThat(k.hasPassenger()).isTrue();
        k.gender = null;
        k.passengerName = "Ayşe Yılmaz";
        assertThat(k.hasPassenger()).isTrue();
    }
}
