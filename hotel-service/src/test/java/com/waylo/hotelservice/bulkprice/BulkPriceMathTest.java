package com.waylo.hotelservice.bulkprice;

import com.waylo.hotelservice.bulkprice.BulkPriceMath.Action;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

class BulkPriceMathTest {

    private static BigDecimal apply(Action a, String v, int r, String old) {
        return BulkPriceMath.apply(a, new BigDecimal(v), r, new BigDecimal(old));
    }

    @Test
    void actionsAndRounding() {
        assertThat(apply(Action.SET, "799.99", 0, "100")).isEqualByComparingTo("799.99");
        assertThat(apply(Action.PERCENT_UP, "10", 0, "1234.56")).isEqualByComparingTo("1358.02");
        assertThat(apply(Action.PERCENT_DOWN, "15", 10, "1000")).isEqualByComparingTo("850");
        assertThat(apply(Action.AMOUNT_UP, "33", 5, "100")).isEqualByComparingTo("135");
        assertThat(apply(Action.AMOUNT_DOWN, "26", 50, "1000")).isEqualByComparingTo("950"); // 974 -> 950
        assertThat(apply(Action.PERCENT_UP, "10", 50, "1200")).isEqualByComparingTo("1300"); // 1320 -> 1300
        assertThat(apply(Action.PERCENT_UP, "1", 1, "99.5")).isEqualByComparingTo("100");
    }

    @Test
    void validation() {
        assertThat(BulkPriceMath.validate(Action.SET, BigDecimal.ZERO, 0)).isNotNull();
        assertThat(BulkPriceMath.validate(Action.PERCENT_DOWN, new BigDecimal("100"), 0)).isNotNull();
        assertThat(BulkPriceMath.validate(Action.PERCENT_UP, new BigDecimal("10"), 3)).contains("rounding");
        assertThat(BulkPriceMath.validate(Action.AMOUNT_UP, new BigDecimal("-1"), 0)).isNotNull();
        assertThat(BulkPriceMath.validate(Action.PERCENT_UP, new BigDecimal("10"), 50)).isNull();
    }
}
