package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** The "Toplam" in the confirmation mail must equal what the customer paid, platform service fee included. */
class OrderPaidTotalTest {

    private static OrderItem item(OrderItemVertical v, String amount, String fee) {
        OrderItem i = new OrderItem();
        i.setVertical(v);
        i.setUnitAmount(new BigDecimal(amount));
        i.setQuantity(1);
        if (fee != null) i.setServiceFeeAmount(new BigDecimal(fee));
        return i;
    }

    @Test
    void paidTotalIncludesServiceFee() {
        assertThat(OrderServiceImpl.paidTotal(List.of(item(OrderItemVertical.FLIGHT, "150.00", "49.00"))))
                .isEqualByComparingTo("199.00");
    }

    @Test
    void hotelOnlyTotalUnchanged() {
        assertThat(OrderServiceImpl.paidTotal(List.of(item(OrderItemVertical.HOTEL, "1200.00", null))))
                .isEqualByComparingTo("1200.00");
    }
}
