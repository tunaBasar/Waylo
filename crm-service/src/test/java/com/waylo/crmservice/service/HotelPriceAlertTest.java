package com.waylo.crmservice.service;

import com.waylo.crmservice.client.HotelStayPriceClient.StayPrice;
import com.waylo.crmservice.domain.PriceAlert;
import com.waylo.crmservice.repository.PriceAlertRepository;
import com.waylo.crmservice.event.OutboxWriter;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** D130: hotel price alerts in the same job: the stay's cheapest total, a wished total, once a day, one call per stay. */
class HotelPriceAlertTest {

    private final FareLookup fares = mock(FareLookup.class);
    private final PriceAlertRepository repo = mock(PriceAlertRepository.class);
    private final PriceAlertJob job = new PriceAlertJob(repo, fares, mock(OutboxWriter.class), mock(TransactionTemplate.class));
    private final UUID customer = UUID.randomUUID();
    private final UUID hotel = UUID.randomUUID();
    private final LocalDate checkIn = LocalDate.now(PriceAlertService.ISTANBUL).plusDays(40);
    private final Instant now = Instant.now();

    private PriceAlert alert(UUID hotelId, String baseline, String wished) {
        PriceAlert a = new PriceAlert(customer, PriceAlert.Vertical.HOTEL, "Antalya", hotelId == null ? "*" : "Kaleiçi Pansiyon",
                "antalya", (hotelId == null ? "*" : hotelId) + "|" + checkIn.plusDays(3) + "|1|", checkIn, 2, now.minusSeconds(3 * 86400));
        a.setHotelId(hotelId);
        a.setCheckOut(checkIn.plusDays(3));
        a.setRooms(1);
        a.setBaselinePrice(new BigDecimal(baseline));
        a.setCurrency("TRY");
        if (wished != null) a.setWishedPrice(new BigDecimal(wished));
        a.setLastCheckedAt(now.minusSeconds(2 * 86400));
        return a;
    }

    private final List<StayPrice> prices = List.of(
            new StayPrice(hotel, "Kaleiçi Pansiyon", "Antalya", new BigDecimal("9800.00"), "TRY"),
            new StayPrice(UUID.randomUUID(), "Lara Otel", "Antalya", new BigDecimal("7200.00"), "TRY"),
            new StayPrice(UUID.randomUUID(), "Alsancak Otel", "İzmir", new BigDecimal("5000.00"), "TRY"));

    @Test
    void oneHotelOrTheCheapestOfTheCity() {
        assertThat(FareLookup.pick(alert(hotel, "10000", null), prices).minPrice()).isEqualByComparingTo("9800.00");
        assertThat(FareLookup.pick(alert(null, "10000", null), prices).minPrice()).isEqualByComparingTo("7200.00");
        assertThat(FareLookup.pick(alert(null, "10000", null), null).kind()).isEqualTo(FareLookup.Kind.UNAVAILABLE);
    }

    @Test
    void aSmallFallIsNotADropButAWishedTotalIs() {
        PriceAlert a = alert(hotel, "10000", null);
        var small = job.check(a, LocalDate.now(PriceAlertService.ISTANBUL), now, FareLookup.Quote.ok(new BigDecimal("9800.00"), "TRY"));
        assertThat(small.outcome()).isEqualTo(PriceAlertJob.Outcome.CHECKED); // 2 % less, the rule wants 5 %
        PriceAlert w = alert(hotel, "10000", "9900");
        var wished = job.check(w, LocalDate.now(PriceAlertService.ISTANBUL), now, FareLookup.Quote.ok(new BigDecimal("9800.00"), "TRY"));
        assertThat(wished.outcome()).isEqualTo(PriceAlertJob.Outcome.DROPPED);
        assertThat(wished.event().getCheckOut()).isEqualTo(checkIn.plusDays(3));
        assertThat(wished.event().getWishedPrice()).isEqualByComparingTo("9900");
    }

    @Test
    void oneCallPerStayAndNotTwiceADay() {
        PriceAlert a = alert(hotel, "10000", null);
        PriceAlert b = alert(null, "10000", null);
        PriceAlert fresh = alert(hotel, "10000", null);
        fresh.setLastCheckedAt(now.minusSeconds(3600)); // checked an hour ago: skipped today
        when(repo.findDue(any(), any())).thenReturn(List.of(a, b, fresh));
        when(fares.hotelPrices(any())).thenReturn(prices);
        job.run();
        verify(fares, times(1)).hotelPrices(any());
    }
}
