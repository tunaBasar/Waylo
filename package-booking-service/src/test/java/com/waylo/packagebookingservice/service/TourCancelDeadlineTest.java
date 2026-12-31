package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Paket Tur Sözleşmeleri Yönetmeliği m.16 "en az otuz gün önce" counts calendar days: a tour on 10.06.2027 08:00 with
 * 30 days is free until the end of 11.05.2027 (Istanbul), whatever the hour of the departure.
 */
class TourCancelDeadlineTest {

    private static final ZoneId IST = ZoneId.of("Europe/Istanbul");

    private static OrderItem tour(LocalDateTime departure, Integer days) {
        OrderItem i = new OrderItem();
        i.setVertical(OrderItemVertical.TOUR);
        i.setPickupAt(departure);
        new CancellationPolicyResolver("", "", "", "", "FREE_UNTIL", "24").applyTour(i, days);
        return i;
    }

    private static Instant deadline(OrderItem i) {
        return CancellationPolicyResolver.serviceStart(i).minus(Duration.ofHours(i.getCancelFreeHoursBefore()));
    }

    @Test
    void thirtiethDayBefore_isFreeUntil2359_andNotAt0001OfTheNextDay() {
        OrderItem i = tour(LocalDateTime.of(2027, 6, 10, 8, 0), 30);
        assertThat(i.getCancelFreeHoursBefore()).isEqualTo(29 * 24 + 8);
        Instant d = deadline(i);
        // free at 11.05 10:00 (the case days x 24 h refused) and at 23:59
        assertThat(LocalDateTime.of(2027, 5, 11, 10, 0).atZone(IST).toInstant()).isBefore(d);
        assertThat(LocalDateTime.of(2027, 5, 11, 23, 59).atZone(IST).toInstant()).isBefore(d);
        // 29 days before, 12.05 00:01, is past it
        assertThat(LocalDateTime.of(2027, 5, 12, 0, 1).atZone(IST).toInstant()).isAfter(d);
        Instant before = LocalDateTime.of(2027, 5, 1, 12, 0).atZone(IST).toInstant();
        assertThat(OrderServiceImpl.cancelRuleText(i, before)).isEqualTo("11.05.2027 gün sonuna kadar ücretsiz iptal");
    }

    @Test
    void minutesOfTheDepartureCountForTheCustomer_andNullIsThirty() {
        OrderItem i = tour(LocalDateTime.of(2027, 6, 10, 23, 45), null);
        assertThat(LocalDateTime.of(2027, 5, 11, 23, 59).atZone(IST).toInstant()).isBefore(deadline(i));
        OrderItem late = tour(LocalDateTime.of(2027, 6, 10, 0, 30), 7);
        assertThat(LocalDateTime.of(2027, 6, 3, 23, 59).atZone(IST).toInstant()).isBefore(deadline(late));
        assertThat(LocalDateTime.of(2027, 6, 4, 0, 31).atZone(IST).toInstant()).isAfter(deadline(late));
    }
}
