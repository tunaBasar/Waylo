package com.waylo.hotelservice.bulkprice;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Set;

/** Pure price arithmetic of a bulk operation. */
public final class BulkPriceMath {

    public enum Action { SET, PERCENT_UP, PERCENT_DOWN, AMOUNT_UP, AMOUNT_DOWN }

    public static final Set<Integer> ROUNDINGS = Set.of(0, 1, 5, 10, 50);
    public static final BigDecimal MAX_AMOUNT = new BigDecimal("10000000");
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private BulkPriceMath() {}

    /** New amount for one night, rounded to the nearest multiple of {@code rounding} (0 = to the kuruş). */
    public static BigDecimal apply(Action action, BigDecimal value, int rounding, BigDecimal old) {
        BigDecimal raw = switch (action) {
            case SET -> value;
            case PERCENT_UP -> old.multiply(HUNDRED.add(value)).divide(HUNDRED, 6, RoundingMode.HALF_UP);
            case PERCENT_DOWN -> old.multiply(HUNDRED.subtract(value)).divide(HUNDRED, 6, RoundingMode.HALF_UP);
            case AMOUNT_UP -> old.add(value);
            case AMOUNT_DOWN -> old.subtract(value);
        };
        if (rounding <= 0) {
            return raw.setScale(2, RoundingMode.HALF_UP);
        }
        BigDecimal step = BigDecimal.valueOf(rounding);
        return raw.divide(step, 0, RoundingMode.HALF_UP).multiply(step).setScale(2, RoundingMode.UNNECESSARY);
    }

    public static String validate(Action action, BigDecimal value, int rounding) {
        if (action == null || value == null) {
            return "action and value are required";
        }
        if (!ROUNDINGS.contains(rounding)) {
            return "rounding must be one of 0, 1, 5, 10, 50";
        }
        if (value.signum() < 0 || (action != Action.SET && value.signum() == 0)) {
            return "value must be greater than zero";
        }
        if (action == Action.SET && value.signum() == 0) {
            return "value must be greater than zero";
        }
        if (action == Action.PERCENT_DOWN && value.compareTo(HUNDRED) >= 0) {
            return "a percent decrease must be below 100";
        }
        if ((action == Action.PERCENT_UP) && value.compareTo(BigDecimal.valueOf(1000)) > 0) {
            return "a percent increase must be at most 1000";
        }
        if (value.compareTo(MAX_AMOUNT) > 0) {
            return "value is too large";
        }
        return null;
    }
}
