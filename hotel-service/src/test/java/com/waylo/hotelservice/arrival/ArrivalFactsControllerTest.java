package com.waylo.hotelservice.arrival;

import com.waylo.hotelservice.amenity.AmenityValidationException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ArrivalFactsControllerTest {

    @Test
    void hourAndPhoneAreCheckedBlankClears() {
        var c = ArrivalFactsController.clean(new ArrivalFactsController.ArrivalFacts(" 14:00 ", "+90 242 836 00 00"));
        assertThat(c.checkInFrom()).isEqualTo("14:00");
        assertThat(c.phone()).isEqualTo("+90 242 836 00 00");
        assertThat(ArrivalFactsController.clean(new ArrivalFactsController.ArrivalFacts("", " ")).phone()).isNull();
        assertThatThrownBy(() -> ArrivalFactsController.clean(new ArrivalFactsController.ArrivalFacts("25:00", null)))
                .isInstanceOf(AmenityValidationException.class);
        assertThatThrownBy(() -> ArrivalFactsController.clean(new ArrivalFactsController.ArrivalFacts(null, "call me")))
                .isInstanceOf(AmenityValidationException.class);
    }

    @Test
    void d149CheckInUntilCheckOutAndDepositAreCleaned() {
        var c = ArrivalFactsController.clean(new ArrivalFactsController.ArrivalFacts("14:00", null, " 23:30 ", "12:00", "YES", " gecelik 500 TL "));
        assertThat(c.checkInUntil()).isEqualTo("23:30");
        assertThat(c.checkOutUntil()).isEqualTo("12:00");
        assertThat(c.extrasDepositText()).isEqualTo("gecelik 500 TL");
        // a text without YES is dropped, NO and "not stated" keep no text
        assertThat(ArrivalFactsController.clean(new ArrivalFactsController.ArrivalFacts(null, null, null, null, "NO", "x")).extrasDepositText()).isNull();
        assertThat(ArrivalFactsController.clean(new ArrivalFactsController.ArrivalFacts(null, null, null, null, null, "x")).extrasDeposit()).isNull();
        assertThatThrownBy(() -> ArrivalFactsController.clean(new ArrivalFactsController.ArrivalFacts(null, null, "24:00", null, null, null)))
                .isInstanceOf(AmenityValidationException.class);
        assertThatThrownBy(() -> ArrivalFactsController.clean(new ArrivalFactsController.ArrivalFacts(null, null, null, null, "MAYBE", null)))
                .isInstanceOf(AmenityValidationException.class);
        assertThatThrownBy(() -> ArrivalFactsController.clean(new ArrivalFactsController.ArrivalFacts(null, null, null, null, "YES", "x".repeat(121))))
                .isInstanceOf(AmenityValidationException.class);
    }
}
