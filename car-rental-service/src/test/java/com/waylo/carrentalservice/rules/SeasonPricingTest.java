package com.waylo.carrentalservice.rules;

import com.waylo.carrentalservice.rules.SeasonPricing.PriceLine;
import com.waylo.carrentalservice.rules.SeasonPricing.Season;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** D125 CAR-SEASON-PRICES-CONTRACT 1 and 5: borders of a season in Europe/Istanbul. */
class SeasonPricingTest {

    private static final BigDecimal DEFAULT = new BigDecimal("1200.00");
    private static final BigDecimal ZERO = new BigDecimal("0.00");
    private static final Season YAZ = new Season("Yaz", LocalDate.of(2027, 6, 1), LocalDate.of(2027, 6, 30),
            new BigDecimal("1500.00"));

    private static Instant at(int month, int day, int hour, int minute) {
        return RentalRules.toInstant(LocalDateTime.of(2027, month, day, hour, minute));
    }

    private static int days(Instant from, Instant to) {
        return RentalRules.chargeableDays(from, to);
    }

    @Test
    void noSeasonIsExactlyTheOldTotal() {
        Instant p = at(2, 10, 10, 0);
        for (int d = 1; d <= 30; d++) {
            SeasonPricing.Price price = SeasonPricing.price(p, d, new BigDecimal("333.33"), List.of(), new BigDecimal("250.00"));
            assertThat(price.total()).isEqualTo(RentalRules.total(d, new BigDecimal("333.33"), new BigDecimal("250.00")));
            assertThat(price.dailyRate()).isEqualByComparingTo("333.33");
            assertThat(price.lines()).containsExactly(new PriceLine(d, new BigDecimal("333.33"), null));
        }
    }

    @Test
    void rentalOverTheDefaultAndASeasonIsSplitAndJoined() {
        Instant p = at(5, 29, 10, 0);
        Instant r = at(6, 3, 10, 0); // 5 days: 29, 30, 31 May default, 1, 2 June Yaz
        SeasonPricing.Price price = SeasonPricing.price(p, days(p, r), DEFAULT, List.of(YAZ), ZERO);
        assertThat(price.lines()).containsExactly(new PriceLine(3, DEFAULT, null),
                new PriceLine(2, new BigDecimal("1500.00"), "Yaz"));
        assertThat(price.total()).isEqualByComparingTo("6600.00");
        assertThat(price.dailyRate()).isEqualByComparingTo("1320.00");
    }

    @Test
    void firstAndLastDayOfTheSeasonBelongToIt() {
        Instant first = at(6, 1, 0, 0);
        assertThat(SeasonPricing.price(first, 1, DEFAULT, List.of(YAZ), ZERO).total()).isEqualByComparingTo("1500.00");
        Instant last = at(6, 30, 20, 0);
        assertThat(SeasonPricing.price(last, 1, DEFAULT, List.of(YAZ), ZERO).total()).isEqualByComparingTo("1500.00");
        Instant after = at(7, 1, 8, 0);
        assertThat(SeasonPricing.price(after, 1, DEFAULT, List.of(YAZ), ZERO).total()).isEqualByComparingTo("1200.00");
        Instant before = at(5, 31, 23, 30);
        assertThat(SeasonPricing.price(before, 1, DEFAULT, List.of(YAZ), ZERO).total()).isEqualByComparingTo("1200.00");
    }

    @Test
    void pickupAt2330CountsItsIstanbulDayNotUtc() {
        // 31 May 23:30 Istanbul is 31 May 20:30 UTC; the next rental day starts 1 June 23:30 Istanbul
        Instant p = at(5, 31, 23, 30);
        SeasonPricing.Price price = SeasonPricing.price(p, 2, DEFAULT, List.of(YAZ), ZERO);
        assertThat(price.lines()).containsExactly(new PriceLine(1, DEFAULT, null),
                new PriceLine(1, new BigDecimal("1500.00"), "Yaz"));
        // 1 June 01:00 Istanbul is still 31 May in UTC: Istanbul decides, so it is a season day
        Instant early = at(6, 1, 1, 0);
        assertThat(SeasonPricing.price(early, 1, DEFAULT, List.of(YAZ), ZERO).total()).isEqualByComparingTo("1500.00");
    }

    @Test
    void returnAfterMidnightAddsADayThatIsPricedByItsStart() {
        // 30 June 10:00 to 1 July 10:30: two days, the second starts 1 July 10:00 and takes the default
        Instant p = at(6, 30, 10, 0);
        Instant r = at(7, 1, 10, 30);
        SeasonPricing.Price price = SeasonPricing.price(p, days(p, r), DEFAULT, List.of(YAZ), ZERO);
        assertThat(price.lines()).containsExactly(new PriceLine(1, new BigDecimal("1500.00"), "Yaz"),
                new PriceLine(1, DEFAULT, null));
        // 29 June 20:00 to 1 July 00:30 (28.5 h): two days starting 29 and 30 June, both Yaz although the return is in July
        Instant p2 = at(6, 29, 20, 0);
        Instant r2 = at(7, 1, 0, 30);
        SeasonPricing.Price price2 = SeasonPricing.price(p2, days(p2, r2), DEFAULT, List.of(YAZ), ZERO);
        assertThat(price2.lines()).containsExactly(new PriceLine(2, new BigDecimal("1500.00"), "Yaz"));
    }

    @Test
    void twoSeasonsAndTheDefaultWithOneWayFee() {
        Season bayram = new Season("Bayram", LocalDate.of(2027, 7, 1), LocalDate.of(2027, 7, 2), new BigDecimal("1999.99"));
        Instant p = at(6, 29, 9, 0);
        SeasonPricing.Price price = SeasonPricing.price(p, 6, DEFAULT, List.of(YAZ, bayram), new BigDecimal("300.00"));
        assertThat(price.lines()).containsExactly(new PriceLine(2, new BigDecimal("1500.00"), "Yaz"),
                new PriceLine(2, new BigDecimal("1999.99"), "Bayram"), new PriceLine(2, DEFAULT, null));
        // 3000 + 3999.98 + 2400 = 9399.98, plus 300 fee
        assertThat(price.total()).isEqualByComparingTo("9699.98");
        assertThat(price.dailyRate()).isEqualByComparingTo("1566.66"); // 9399.98 / 6 = 1566.663 HALF_UP
    }

    @Test
    void neighbourSeasonsWithTheSamePriceButAnotherNameStaySeparate() {
        Season a = new Season("A", LocalDate.of(2027, 6, 1), LocalDate.of(2027, 6, 1), DEFAULT);
        SeasonPricing.Price price = SeasonPricing.price(at(5, 31, 10, 0), 2, DEFAULT, List.of(a), ZERO);
        assertThat(price.lines()).hasSize(2);
        assertThat(price.total()).isEqualByComparingTo("2400.00");
    }
}
