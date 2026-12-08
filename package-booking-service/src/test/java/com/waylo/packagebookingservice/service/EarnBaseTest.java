package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItem;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/** LOYALTY-CONTRACT.md 2/8: the redeemed event carries what was actually paid for the item, never gross or the fee. */
class EarnBaseTest {

    private static OrderItem item(String gross, String net, String fee) {
        OrderItem i = new OrderItem();
        i.setUnitAmount(new BigDecimal(net != null ? net : gross));
        i.setQuantity(1);
        i.setGrossAmount(gross == null ? null : new BigDecimal(gross));
        i.setNetAmount(net == null ? null : new BigDecimal(net));
        if (fee != null) i.setServiceFeeAmount(new BigDecimal(fee));
        return i;
    }

    @Test
    void pointsSpentLowerTheBase() {
        // 1.500 TL, 1.000 points (10,00 TL "Puan indirimi") -> 1.490 TL paid
        assertThat(VoucherRedemptionService.earnBase(item("1500.00", "1490.00", null))).isEqualByComparingTo("1490.00");
    }

    @Test
    void promoLowersTheBase_andTheFlightFeeIsNotIncluded() {
        assertThat(VoucherRedemptionService.earnBase(item("1000.00", "900.00", "49.00"))).isEqualByComparingTo("900.00");
    }

    @Test
    void couponPaidItemEarnsNothing() {
        assertThat(VoucherRedemptionService.earnBase(item("400.00", "0.00", null))).isEqualByComparingTo("0");
    }

    @Test
    void oldRowsFallBack() {
        assertThat(VoucherRedemptionService.earnBase(item("700.00", null, null))).isEqualByComparingTo("700.00");
        OrderItem legacy = new OrderItem();
        legacy.setUnitAmount(new BigDecimal("250.00"));
        legacy.setQuantity(2);
        assertThat(VoucherRedemptionService.earnBase(legacy)).isEqualByComparingTo("500.00");
    }
}
