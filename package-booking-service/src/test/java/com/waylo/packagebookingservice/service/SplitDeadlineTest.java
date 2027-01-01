package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** hog 01.01.2027 (#263613a4): a split deadline ends before the first service starts. */
class SplitDeadlineTest {

    private static OrderItem bus(String pickup) {
        OrderItem i = new OrderItem();
        i.setVertical(OrderItemVertical.BUS);
        i.setPickupAt(LocalDateTime.parse(pickup));
        return i;
    }

    @Test
    void aBusAt08NextDayEndsTheDeadlineTwoHoursBefore() {
        Instant window = Instant.parse("2027-01-02T10:48:00Z"); // 13:48 Istanbul, 24 h after the order
        Instant d = SplitService.deadlineBeforeService(window, List.of(bus("2027-01-02T08:00:00")));
        assertThat(d).isEqualTo(Instant.parse("2027-01-02T03:00:00Z")); // 06:00 Istanbul
    }

    private static OrderItem hotel(String checkIn) {
        OrderItem h = new OrderItem();
        h.setVertical(OrderItemVertical.HOTEL);
        h.setCheckIn(LocalDate.parse(checkIn));
        return h;
    }

    @Test
    void aHotelOfTonightEndsAt20AndTomorrowKeepsTheFullWindowUpTo20() {
        // order at 15:00 Istanbul today, window to 15:00 tomorrow
        Instant window = Instant.parse("2027-01-02T12:00:00Z");
        assertThat(SplitService.deadlineBeforeService(window, List.of(hotel("2027-01-01")))).isEqualTo(Instant.parse("2027-01-01T17:00:00Z")); // 20:00
        assertThat(SplitService.deadlineBeforeService(window, List.of(hotel("2027-01-02")))).isEqualTo(window); // before 20:00 tomorrow
        Instant lateWindow = Instant.parse("2027-01-02T18:00:00Z"); // 21:00 tomorrow
        assertThat(SplitService.deadlineBeforeService(lateWindow, List.of(hotel("2027-01-02")))).isEqualTo(Instant.parse("2027-01-02T17:00:00Z"));
    }

    @Test
    void aHotelOfTonightAt1930LeavesLessThanAnHour() {
        Instant now = Instant.parse("2027-01-01T16:30:00Z"); // 19:30 Istanbul
        Instant d = SplitService.deadlineBeforeService(now.plus(java.time.Duration.ofHours(24)), List.of(hotel("2027-01-01")));
        assertThat(d.isBefore(now.plus(SplitService.MIN_SPLIT_TIME))).isTrue(); // refused by create
    }

    @Test
    void hotelPlusBusTakesTheEarlierAndACancelledItemDoesNotCount() {
        Instant window = Instant.parse("2027-01-02T10:48:00Z");
        assertThat(SplitService.deadlineBeforeService(window, List.of(hotel("2027-02-08"), bus("2027-01-02T08:00:00"))))
                .isEqualTo(Instant.parse("2027-01-02T03:00:00Z"));
        OrderItem gone = bus("2027-01-01T20:00:00");
        gone.setCancelOutcome("REFUND");
        assertThat(SplitService.deadlineBeforeService(window, List.of(hotel("2027-02-08"), gone))).isEqualTo(window);
    }

    @Test
    void theRefusalSentenceIsFormalTurkish() {
        assertThat(SplitService.SPLIT_TOO_LATE_TEXT).contains("bölüşmeden ödeyin").doesNotContain("?");
    }
}
