package com.waylo.packagebookingservice.tour;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** DECISIONS-3112 8.3 with the guardian rule of 3.1: birth dates, guardians under 18, child price, single rooms, ages. */
class TourRulesTest {

    static final LocalDate DEPARTURE = LocalDate.of(2027, 6, 10);
    static final LocalDate TODAY = LocalDate.of(2027, 1, 5);
    static final TourRules.Price PRICE = new TourRules.Price(new BigDecimal("10000.00"), new BigDecimal("6000.00"), 11,
            new BigDecimal("2500.00"));
    // valid T.C. kimlik numbers (checksum)
    static final String TC1 = "10000000146";
    static final String TC2 = "11111111110";
    static final String TC3 = "12345678950";

    static TourRules.Traveller t(String id, LocalDate birth, String gName, String gPhone, Integer guardianOf) {
        return new TourRules.Traveller("Ayşe", "Yılmaz" + id.substring(9), "TCKN", id, null, birth, gName, gPhone, guardianOf);
    }

    @Test
    void adultAndChild_childPriceAndSingleRoom_total() {
        var party = TourRules.check(List.of(t(TC1, LocalDate.of(1980, 1, 1), null, null, null),
                t(TC2, LocalDate.of(2019, 1, 1), null, "+90 532 000 00 00", 1)), DEPARTURE, TODAY, null, null, PRICE, 1);
        assertThat(party.adults()).isEqualTo(1);
        assertThat(party.children()).isEqualTo(1);
        assertThat(party.total()).isEqualByComparingTo("18500.00");
        assertThat(party.travellers().get(1).guardianName()).isEqualTo("Ayşe Yılmaz46");
    }

    @Test
    void adultPhone_optional_checkedAndKept_childPhoneIgnored() {
        var adult = new TourRules.Traveller("Ali", "Demir", "TCKN", TC1, null, LocalDate.of(1980, 1, 1), null, null, null, null, " +90 532 111 22 33 ");
        var child = new TourRules.Traveller("Efe", "Demir", "TCKN", TC2, null, LocalDate.of(2019, 1, 1), null, "+905320000000", 1, null, "+905329999999");
        var party = TourRules.check(List.of(adult, child), DEPARTURE, TODAY, null, null, PRICE, 0);
        assertThat(party.travellers().get(0).phone()).isEqualTo("+90 532 111 22 33");
        assertThat(party.travellers().get(1).phone()).isNull(); // a minor is reached through the guardian
        assertThat(TourRules.check(List.of(t(TC1, LocalDate.of(1980, 1, 1), null, null, null)), DEPARTURE, TODAY, null, null, PRICE, 0)
                .travellers().get(0).phone()).isNull();
        var bad = new TourRules.Traveller("Ali", "Demir", "TCKN", TC1, null, LocalDate.of(1980, 1, 1), null, null, null, null, "12");
        assertThatThrownBy(() -> TourRules.check(List.of(bad), DEPARTURE, TODAY, null, null, PRICE, 0))
                .isInstanceOfSatisfying(TourException.class, e -> assertThat(e.getCode()).isEqualTo("INVALID_PHONE"));
    }

    @Test
    void minorAlone_withoutGuardian_isGuardianRequiredWithPassengerNumber() {
        assertThatThrownBy(() -> TourRules.check(List.of(t(TC1, LocalDate.of(1980, 1, 1), null, null, null),
                t(TC2, LocalDate.of(2012, 3, 1), null, null, null)), DEPARTURE, TODAY, null, null, PRICE, 0))
                .isInstanceOfSatisfying(TourException.class, e -> {
                    assertThat(e.getCode()).isEqualTo("GUARDIAN_REQUIRED");
                    assertThat(e.getStatus()).isEqualTo(422);
                    assertThat(e.getMessage()).startsWith("Passenger 2:");
                });
    }

    @Test
    void minorWithNamedGuardian_needsPhoneToo() {
        assertThatThrownBy(() -> TourRules.check(List.of(t(TC2, LocalDate.of(2012, 3, 1), "Veli Kaya", "", null)),
                DEPARTURE, TODAY, null, null, PRICE, 0))
                .isInstanceOfSatisfying(TourException.class, e -> assertThat(e.getCode()).isEqualTo("GUARDIAN_REQUIRED"));
        var ok = TourRules.check(List.of(t(TC2, LocalDate.of(2012, 3, 1), "Veli Kaya", "+905320000000", null)),
                DEPARTURE, TODAY, null, null, PRICE, 0);
        assertThat(ok.travellers().get(0).guardianName()).isEqualTo("Veli Kaya");
    }

    @Test
    void eighteenOnTheDepartureDay_isAdult() {
        var party = TourRules.check(List.of(t(TC1, DEPARTURE.minusYears(18), null, null, null)), DEPARTURE, TODAY, null, null, PRICE, 0);
        assertThat(party.travellers().get(0).guardianName()).isNull();
        assertThat(TourRules.ageOn(DEPARTURE.minusYears(18).plusDays(1), DEPARTURE)).isEqualTo(17);
    }

    @Test
    void chosenGuardianMustBeAnAdultOfThePurchase() {
        assertThatThrownBy(() -> TourRules.check(List.of(t(TC1, LocalDate.of(2011, 1, 1), null, "+905320000000", 2),
                t(TC2, LocalDate.of(2010, 1, 1), "Veli Kaya", "+905320000000", null)), DEPARTURE, TODAY, null, null, PRICE, 0))
                .isInstanceOfSatisfying(TourException.class, e -> assertThat(e.getCode()).isEqualTo("GUARDIAN_REQUIRED"));
    }

    @Test
    void impossibleOrMissingBirthDate_isInvalidBirthDate() {
        for (LocalDate bad : new LocalDate[]{null, LocalDate.of(1850, 1, 1), TODAY.plusDays(1)}) {
            assertThatThrownBy(() -> TourRules.check(List.of(t(TC1, bad, null, null, null)), DEPARTURE, TODAY, null, null, PRICE, 0))
                    .isInstanceOfSatisfying(TourException.class, e -> {
                        assertThat(e.getCode()).isEqualTo("INVALID_BIRTH_DATE");
                        assertThat(e.getMessage()).startsWith("Passenger 1:");
                    });
        }
    }

    @Test
    void ageLimitsSingleRoomsAndDuplicates() {
        assertThatThrownBy(() -> TourRules.check(List.of(t(TC1, LocalDate.of(2021, 1, 1), "Veli Kaya", "+905320000000", null)),
                DEPARTURE, TODAY, (short) 7, null, PRICE, 0))
                .isInstanceOfSatisfying(TourException.class, e -> assertThat(e.getCode()).isEqualTo("AGE_NOT_ALLOWED"));
        assertThatThrownBy(() -> TourRules.check(List.of(t(TC1, LocalDate.of(1980, 1, 1), null, null, null)),
                DEPARTURE, TODAY, null, null, PRICE, 2))
                .isInstanceOfSatisfying(TourException.class, e -> assertThat(e.getCode()).isEqualTo("TOUR_PARTY_INVALID"));
        var noSingle = new TourRules.Price(new BigDecimal("100"), null, null, null);
        assertThatThrownBy(() -> TourRules.check(List.of(t(TC1, LocalDate.of(1980, 1, 1), null, null, null)),
                DEPARTURE, TODAY, null, null, noSingle, 1))
                .isInstanceOfSatisfying(TourException.class, e -> assertThat(e.getCode()).isEqualTo("SINGLE_ROOM_NOT_OFFERED"));
        assertThatThrownBy(() -> TourRules.check(List.of(t(TC3, LocalDate.of(1980, 1, 1), null, null, null),
                t(TC3, LocalDate.of(1981, 1, 1), null, null, null)), DEPARTURE, TODAY, null, null, PRICE, 0))
                .hasMessageContaining("Passenger 2:");
    }

    @Test
    void withoutChildPrice_childrenPayTheAdultPrice() {
        var adultOnly = new TourRules.Price(new BigDecimal("100.00"), null, null, null);
        var party = TourRules.check(List.of(t(TC2, LocalDate.of(2019, 1, 1), "Veli Kaya", "+905320000000", null)),
                DEPARTURE, TODAY, null, null, adultOnly, 0);
        assertThat(party.children()).isZero();
        assertThat(party.total()).isEqualByComparingTo("100.00");
    }
}
