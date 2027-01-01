package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.FlightHoldClient;
import com.waylo.packagebookingservice.dto.FlightPassenger;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** FLIGHT-CHILDREN-CONTRACT.md 2, 3: party rules, ages on the travel date, seated count and the passengers JSON. */
class FlightPartyTest {

    static final LocalDate TRAVEL = LocalDate.of(2026, 12, 22);
    static final tools.jackson.databind.json.JsonMapper M = tools.jackson.databind.json.JsonMapper.builder().build();

    static FlightPassenger p(String first, String type, LocalDate born, Integer infantOf, String tckn, String seat) {
        return new FlightPassenger(first, "Öztürk", "TCKN", tckn, "TR", seat, null, null, born, null, null, null, null,
                null, type, infantOf);
    }

    static FlightPassenger adult() { return p("Çağlar", "ADULT", null, null, "10000000146", null); }

    static FlightPassenger child() { return p("Deniz", "CHILD", LocalDate.of(2018, 6, 1), null, "10000000214", null); }

    static FlightPassenger infant(Integer infantOf) {
        return p("Ela", "INFANT", LocalDate.of(2025, 10, 1), infantOf, "10000000146", null);
    }

    static String code(Runnable r) {
        try {
            r.run();
        } catch (BusinessRuleException e) {
            return e.getRuleCode();
        }
        return null;
    }

    @Test
    void infantSitsWithTheFirstFreeAdultByDefault() {
        assertThat(FlightParty.infantOf(List.of(adult(), adult(), child(), infant(null), infant(0))))
                .isEqualTo(Arrays.asList(null, null, null, 1, 0));
        assertThat(FlightParty.mixed(List.of(adult(), adult()))).isFalse();
        assertThat(FlightParty.mixed(List.of(adult(), infant(null)))).isTrue();
    }

    @Test
    void badPartiesAreInvalidPassengers() {
        assertThat(code(() -> FlightParty.infantOf(List.of(child(), adult())))).isEqualTo("INVALID_PASSENGERS");
        assertThat(code(() -> FlightParty.infantOf(List.of(adult(), infant(null), infant(null))))).isEqualTo("INVALID_PASSENGERS");
        assertThat(code(() -> FlightParty.infantOf(List.of(adult(), child(), infant(1))))).isEqualTo("INVALID_PASSENGERS");
        assertThat(code(() -> FlightParty.infantOf(List.of(child())))).isEqualTo("INVALID_PASSENGERS");
    }

    @Test
    void infantGetsNoSeat() {
        FlightPassenger seated = p("Ela", "INFANT", LocalDate.of(2025, 10, 1), null, "10000000214", "12A");
        assertThatThrownBy(() -> FlightParty.infantOf(List.of(adult(), seated)))
                .isInstanceOf(BusinessRuleException.class).hasMessage("Kucaktaki bebek için koltuk seçilmez.");
    }

    @Test
    void birthDateMustFitTheTypeOnTheTravelDate() {
        FlightParty.checkAges(List.of(adult(), child(), infant(null)), TRAVEL);
        assertThat(code(() -> FlightParty.checkAges(List.of(adult(),
                p("Deniz", "CHILD", LocalDate.of(2025, 1, 1), null, "10000000214", null)), TRAVEL)))
                .isEqualTo("PASSENGER_AGE_MISMATCH");
        assertThat(code(() -> FlightParty.checkAges(List.of(adult(),
                p("Ela", "INFANT", LocalDate.of(2024, 12, 22), null, "10000000214", null)), TRAVEL)))
                .isEqualTo("PASSENGER_AGE_MISMATCH"); // 2 on the travel date
        assertThat(code(() -> FlightParty.checkAges(List.of(adult(),
                p("Deniz", "CHILD", null, null, "10000000214", null)), TRAVEL))).isEqualTo("PASSENGER_AGE_MISMATCH");
        assertThat(code(() -> FlightParty.checkAges(List.of(
                p("Can", "ADULT", LocalDate.of(2016, 1, 1), null, "10000000146", null)), TRAVEL)))
                .isEqualTo("PASSENGER_AGE_MISMATCH");
        assertThatThrownBy(() -> FlightParty.checkAges(List.of(adult(),
                p("Deniz", "CHILD", LocalDate.of(2025, 1, 1), null, "10000000214", null)), TRAVEL))
                .hasMessage("Yolcunun yaşı seçtiğiniz yolcu türüne uymuyor.");
    }

    @Test
    void teensFitChildAndAdultEighteenIsNoChild() {
        // FLIGHT-CHILDREN-CONTRACT.md 7 (D119): CHILD 2-17, INFANT under 2, ADULT 12+ on the travel date
        LocalDate born15 = TRAVEL.minusYears(15);
        FlightParty.checkAges(List.of(adult(), p("Deniz", "CHILD", born15, null, "10000000214", null)), TRAVEL);
        FlightParty.checkAges(List.of(adult(), p("Deniz", "CHILD", TRAVEL.minusYears(17), null, "10000000214", null),
                p("Ece", "CHILD", TRAVEL.minusYears(2), null, "10000000146", null)), TRAVEL);
        FlightParty.checkAges(List.of(p("Can", "ADULT", TRAVEL.minusYears(12), null, "10000000146", null)), TRAVEL);
        assertThat(code(() -> FlightParty.checkAges(List.of(adult(),
                p("Deniz", "CHILD", TRAVEL.minusYears(18), null, "10000000214", null)), TRAVEL)))
                .isEqualTo("PASSENGER_AGE_MISMATCH");
        assertThat(code(() -> FlightParty.checkAges(List.of(
                p("Can", "ADULT", TRAVEL.minusYears(12).plusDays(1), null, "10000000146", null)), TRAVEL)))
                .isEqualTo("PASSENGER_AGE_MISMATCH"); // 11 on the travel date
        assertThat(FlightParty.fits(born15, FlightParty.CHILD, TRAVEL)).isTrue();
        assertThat(FlightParty.fits(born15, FlightParty.ADULT, TRAVEL)).isTrue();
        assertThat(FlightParty.fits(born15, FlightParty.INFANT, TRAVEL)).isFalse();
        assertThat(FlightParty.fits(TRAVEL.minusYears(2).plusDays(1), FlightParty.INFANT, TRAVEL)).isTrue();
        assertThat(FlightParty.fits(TRAVEL.minusYears(2).plusDays(1), FlightParty.CHILD, TRAVEL)).isFalse();
    }

    @Test
    void internalAdultItemListsItsInfantWithoutAHold() throws Exception {
        List<FlightPassenger> list = List.of(adult(), child(), p("Ela", "INFANT", LocalDate.of(2025, 10, 1), null,
                "10000000214", null));
        List<Integer> infantOf = FlightParty.infantOf(list);
        var adultJson = M.readTree(OrderServiceImpl.internalPassengersJson(list, 0, infantOf));
        assertThat(adultJson.size()).isEqualTo(2);
        assertThat(adultJson.path(0).path("type").asString()).isEqualTo("ADULT");
        assertThat(adultJson.path(1).path("type").asString()).isEqualTo("INFANT");
        assertThat(adultJson.path(1).path("infantOf").asInt()).isZero();
        assertThat(adultJson.path(1).path("firstName").asString()).isEqualTo("Ela");
        assertThat(adultJson.path(1).path("identityNumber").asString()).doesNotContain("10000000214");
        var childJson = M.readTree(OrderServiceImpl.internalPassengersJson(list, 1, infantOf));
        assertThat(childJson.size()).isEqualTo(1);
        assertThat(childJson.path(0).path("type").asString()).isEqualTo("CHILD");
        // y9-supheci-3: the ages travel for "Bu yolculuğu tekrar al", the adult has none, the child's birth date stays out
        var today = LocalDate.now(java.time.ZoneId.of("Europe/Istanbul"));
        assertThat(childJson.path(0).path("age").asInt()).isEqualTo(java.time.Period.between(LocalDate.of(2018, 6, 1), today).getYears());
        assertThat(childJson.path(0).has("birthDate")).isFalse();
        assertThat(adultJson.path(0).has("age")).isFalse();
        assertThat(adultJson.path(1).path("age").asInt()).isEqualTo(java.time.Period.between(LocalDate.of(2025, 10, 1), today).getYears());
    }

    static FlightHoldClient.HoldDto hold(String passengersJson, Integer adults) throws Exception {
        return new FlightHoldClient.HoldDto(UUID.randomUUID(), "DUFFEL", "ZZ1234", "Duffel Airways", "IST", "LHR",
                Instant.parse("2026-12-22T05:00:00Z"), Instant.parse("2026-12-22T09:35:00Z"), "ECONOMY", null, "CAGLAR",
                "OZTURK", "TRY", new BigDecimal("7657.02"), BigDecimal.ZERO, "HELD", Instant.now().plusSeconds(3600), null,
                null, null, null, null, "USD", new BigDecimal("150.00"), new BigDecimal("51.0468"), true, null, null, true,
                null, null, null, null, passengersJson == null ? null : M.readTree(passengersJson), null, null, adults, null);
    }

    @Test
    void serviceFeeCountsSeatedPassengersOnly() throws Exception {
        var family = hold("[{\"index\":0,\"firstName\":\"CAGLAR\",\"lastName\":\"OZTURK\",\"type\":\"ADULT\"},"
                + "{\"index\":1,\"firstName\":\"DENIZ\",\"lastName\":\"OZTURK\",\"type\":\"CHILD\"},"
                + "{\"index\":2,\"firstName\":\"ELA\",\"lastName\":\"OZTURK\",\"type\":\"INFANT\",\"infantOf\":0}]", 1);
        assertThat(family.seatedCount()).isEqualTo(2);
        // D112 holds without types: every passenger an adult
        var twoAdults = hold("[{\"index\":0,\"firstName\":\"A\",\"lastName\":\"B\"},"
                + "{\"index\":1,\"firstName\":\"C\",\"lastName\":\"D\"}]", 2);
        assertThat(twoAdults.seatedCount()).isEqualTo(2);
        assertThat(hold(null, null).seatedCount()).isEqualTo(1);
        var json = M.readTree(OrderServiceImpl.duffelPassengersJson(family));
        assertThat(json.path(1).path("type").asString()).isEqualTo("CHILD");
        assertThat(json.path(2).path("type").asString()).isEqualTo("INFANT");
        assertThat(json.path(2).path("infantOf").asInt()).isZero();
        assertThat(M.readTree(OrderServiceImpl.duffelPassengersJson(twoAdults)).path(0).path("type").asString())
                .isEqualTo("ADULT");
    }
}
