package com.waylo.packagebookingservice.tripideas;

import com.waylo.packagebookingservice.client.TripBusClient;
import com.waylo.packagebookingservice.client.TripFlightClient;
import com.waylo.packagebookingservice.client.TripStaysClient;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** TRIP-BUDGET-CONTRACT (D141): the honest merge, its order and the party arithmetic the cart also uses. */
class TripIdeasTest {

    private static TripStaysClient.CityStay stay(String city, String total) {
        return new TripStaysClient.CityStay(city, UUID.randomUUID(), city + " Otel", 3, 3, new TripStaysClient.Money(new BigDecimal(total), "TRY"));
    }

    private static TripBusClient.Leg busLeg(String price, boolean late) {
        return new TripBusClient.Leg(UUID.randomUUID(), 0, 1, "Metro", LocalDateTime.of(2027, 2, 8, 22, 0),
                LocalDateTime.of(2027, 2, 9, 6, 10), new BigDecimal(price), "TRY", 40, late);
    }

    private static TripFlightClient.Leg flightLeg(String group) {
        return new TripFlightClient.Leg("WY1", "Waylo Air", "ECONOMY", "IST", "AYT", Instant.parse("2027-02-08T07:00:00Z"),
                Instant.parse("2027-02-08T08:10:00Z"), new BigDecimal("1000"), new BigDecimal("750"), new BigDecimal(group), 9, false);
    }

    private final TripIdeas.Party family = new TripIdeas.Party(2, List.of(8, 1)); // 2 adults, a seated child, a lap infant

    @Test
    void sumOnlyWhenStayAndBothLegsAreKnown() {
        List<TripIdeas.Idea> ideas = TripIdeas.merge("İstanbul",
                List.of(stay("Antalya", "6000"), stay("Bursa", "3000"), stay("Van", "2000"), stay("İstanbul", "5000")),
                List.of(new TripBusClient.CityTrips("Bursa", busLeg("300", false), busLeg("300", false)),
                        new TripBusClient.CityTrips("Van", busLeg("900", true), null)),
                List.of(new TripFlightClient.CityFares("antalya", flightLeg("2750"), flightLeg("2750"))),
                family, new BigDecimal("50"), new BigDecimal("20000"));

        TripIdeas.Idea bursa = ideas.stream().filter(i -> i.city().equals("Bursa")).findFirst().orElseThrow();
        // the bus seats the whole party (4), both legs: 300 * 4 * 2
        assertThat(bursa.bus().total()).isEqualByComparingTo("2400");
        assertThat(bursa.sum()).isEqualByComparingTo("5400");
        assertThat(bursa.known()).isEqualTo("STAY_AND_BUS");

        TripIdeas.Idea antalya = ideas.stream().filter(i -> i.city().equals("Antalya")).findFirst().orElseThrow();
        // 2 * 2750 group fares + service fee 50 per seated passenger (3, the infant pays none) per leg (2) = 300
        assertThat(antalya.flight().total()).isEqualByComparingTo("5800");
        assertThat(antalya.sum()).isEqualByComparingTo("11800");

        TripIdeas.Idea van = ideas.stream().filter(i -> i.city().equals("Van")).findFirst().orElseThrow();
        assertThat(van.sum()).isNull(); // the way back is unknown: never a sum that looks complete
        assertThat(van.known()).isEqualTo("STAY_ONLY");

        TripIdeas.Idea home = ideas.stream().filter(TripIdeas.Idea::origin).findFirst().orElseThrow();
        assertThat(home.known()).isEqualTo("STAY_AT_HOME");
        assertThat(home.sum()).isEqualByComparingTo("5000");

        // known sums first by price, then the stay-only line
        assertThat(ideas).extracting(TripIdeas.Idea::city).containsExactly("İstanbul", "Bursa", "Antalya", "Van");
    }

    @Test
    void overBudgetGoesLastAndInTimeArrivalWins() {
        List<TripIdeas.Idea> ideas = TripIdeas.merge("Ankara", List.of(stay("Antalya", "6000"), stay("İzmir", "1000")),
                List.of(new TripBusClient.CityTrips("Antalya", busLeg("100", true), busLeg("100", false))),
                List.of(new TripFlightClient.CityFares("Antalya", flightLeg("2000"), flightLeg("2000"))),
                new TripIdeas.Party(1, List.of()), null, new BigDecimal("5000"));
        assertThat(ideas).extracting(TripIdeas.Idea::city).containsExactly("İzmir", "Antalya");
        TripIdeas.Idea antalya = ideas.get(1);
        assertThat(antalya.known()).isEqualTo("STAY_AND_FLIGHT"); // the bus is cheaper but arrives a day late
        assertThat(antalya.fitsBudget()).isFalse();
    }

    @Test
    void boundsOfTheRequest() {
        LocalDate today = LocalDate.of(2027, 1, 1);
        TripIdeas.Party one = new TripIdeas.Party(1, List.of());
        assertThat(TripIdeas.invalid(today, today.plusDays(1), today.plusDays(31), one, "Ankara")).isNull();
        assertThat(TripIdeas.invalid(today, today.plusDays(1), today.plusDays(32), one, "Ankara")).isEqualTo("checkOut");
        assertThat(TripIdeas.invalid(today, today.plusDays(331), today.plusDays(332), one, "Ankara")).isEqualTo("checkIn");
        assertThat(TripIdeas.invalid(today, today.plusDays(1), today.plusDays(2), new TripIdeas.Party(1, List.of(18)), "Ankara")).isEqualTo("party");
        assertThat(TripIdeas.invalid(today, today.plusDays(1), today.plusDays(2), one, " ")).isEqualTo("origin");
    }
}
