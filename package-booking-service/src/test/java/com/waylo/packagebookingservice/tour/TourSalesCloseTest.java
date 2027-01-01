package com.waylo.packagebookingservice.tour;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;

import static org.assertj.core.api.Assertions.assertThat;

/** V59 (y7-2): sales close the tour's hours before the start, 24 by default; a tour of 08:55 is not on sale at 08:10. */
class TourSalesCloseTest {

    private static TourDeparture departure(LocalDate day, LocalTime time) {
        TourDeparture d = new TourDeparture();
        d.startDate = day;
        d.startTime = time;
        d.state = TourDeparture.State.OPEN;
        d.capacity = 40;
        d.taken = 0;
        return d;
    }

    @Test
    void defaultIs24Hours_andTheAgencyValueCounts() {
        LocalDate day = LocalDate.of(2027, 1, 1);
        TourDeparture d = departure(day, LocalTime.of(8, 55));
        var at0810 = day.atTime(8, 10).atZone(ZoneId.of("Europe/Istanbul")).toInstant();
        Tour t = new Tour();
        assertThat(TourService.salesClose(t)).hasHours(24);
        assertThat(TourService.onSale(d, at0810, TourService.salesClose(t))).isFalse();
        t.salesCloseHours = 2;
        var at0650 = day.atTime(6, 50).atZone(ZoneId.of("Europe/Istanbul")).toInstant();
        assertThat(TourService.onSale(d, at0650, TourService.salesClose(t))).isTrue();
        assertThat(TourService.onSale(d, at0810, TourService.salesClose(t))).isFalse();
        var dayBefore = day.minusDays(1).atTime(8, 0).atZone(ZoneId.of("Europe/Istanbul")).toInstant();
        t.salesCloseHours = 24;
        assertThat(TourService.onSale(d, dayBefore, TourService.salesClose(t))).isTrue();
    }
}
