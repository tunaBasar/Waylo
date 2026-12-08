package com.waylo.flightseatinventoryservice.supplier.fx;

import com.waylo.flightseatinventoryservice.domain.FxRate;
import com.waylo.flightseatinventoryservice.repository.FxRateRepository;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** TCMB parsing, stale rate and caching (DUFFEL-ADAPTER-CONTRACT.md 2.4, 8). */
class TcmbFxServiceTest {

    static final Instant NOW = Instant.parse("2026-12-08T09:00:00Z");

    static byte[] xml() throws Exception {
        return bytes("/tcmb/today.xml");
    }

    static byte[] bytes(String path) throws Exception {
        try (InputStream in = TcmbFxServiceTest.class.getResourceAsStream(path)) {
            return in.readAllBytes();
        }
    }

    @Test
    void parsesRecordedLiveBytesWithTheirOwnEncoding() throws Exception {
        TcmbFxService.Parsed p = TcmbFxService.parse(bytes("/tcmb/today-live.xml"));
        assertEquals(LocalDate.of(2026, 12, 8), p.date());
        assertEquals(new BigDecimal("51.046800"), p.rates().get("USD"));
        assertEquals(new BigDecimal("0.318680"), p.rates().get("JPY"));
    }

    @Test
    void failedFetchIsRetriedAfterFiveMinutesNotThirty() throws Exception {
        when(feed.fetchTodayXml()).thenThrow(new IllegalStateException("TCMB today.xml answered HTTP 500")).thenReturn(xml());
        when(repo.findFirstByCurrencyOrderByRateDateDesc("USD")).thenReturn(Optional.empty());
        TcmbFxService s = service(NOW);
        s.rate("USD");
        assertEquals(NOW.plusSeconds(5 * 60), s.nextFetch());
        s.refreshIfDue(NOW.plusSeconds(4 * 60));
        verify(feed, times(1)).fetchTodayXml();
        s.refreshIfDue(NOW.plusSeconds(5 * 60));
        verify(feed, times(2)).fetchTodayXml();
        assertEquals(NOW.plusSeconds(5 * 60 + 30 * 60), s.nextFetch()); // success: the 30 minute cache again
    }

    @Test
    void timeoutIsRetriedAfterFiveMinutes() {
        when(feed.fetchTodayXml()).thenThrow(new java.io.UncheckedIOException(new java.net.http.HttpTimeoutException("request timed out")));
        TcmbFxService s = service(NOW);
        s.onReady();
        assertEquals(NOW.plusSeconds(5 * 60), s.nextFetch());
    }

    @Test
    void readyEventFetchesOnce() throws Exception {
        when(feed.fetchTodayXml()).thenReturn(xml());
        TcmbFxService s = service(NOW);
        s.onReady();
        verify(feed, times(1)).fetchTodayXml();
        verify(repo, atLeastOnce()).save(any(FxRate.class));
    }

    @Test
    void parsesSellingDividedByUnitAndSkipsBlank() throws Exception {
        TcmbFxService.Parsed p = TcmbFxService.parse(xml());
        assertEquals(LocalDate.of(2026, 12, 8), p.date());
        assertEquals(new BigDecimal("51.046800"), p.rates().get("USD"));
        assertEquals(new BigDecimal("0.330100"), p.rates().get("JPY")); // Unit 100
        assertFalse(p.rates().containsKey("XDR"));
    }

    FxRateRepository repo = mock(FxRateRepository.class);
    TcmbFeed feed = mock(TcmbFeed.class);

    TcmbFxService service(Instant now) {
        return new TcmbFxService(feed, repo, Clock.fixed(now, ZoneOffset.UTC));
    }

    @Test
    void freshRateIsStoredAndReturned() throws Exception {
        when(feed.fetchTodayXml()).thenReturn(xml());
        when(repo.findFirstByCurrencyOrderByRateDateDesc("USD"))
                .thenReturn(Optional.of(new FxRate("USD", LocalDate.of(2026, 12, 8), new BigDecimal("51.046800"), NOW)));
        Optional<TcmbFxService.Rate> r = service(NOW).rate("USD");
        assertTrue(r.isPresent());
        assertEquals(new BigDecimal("51.046800"), r.get().rate());
        verify(repo, atLeastOnce()).save(any(FxRate.class));
    }

    @Test
    void staleRateHidesOffers() {
        when(feed.fetchTodayXml()).thenThrow(new RuntimeException("down"));
        when(repo.findFirstByCurrencyOrderByRateDateDesc("USD"))
                .thenReturn(Optional.of(new FxRate("USD", LocalDate.of(2026, 12, 3), new BigDecimal("50"), NOW)));
        assertTrue(service(NOW).rate("USD").isEmpty()); // 5 days old
    }

    @Test
    void fourDayOldRateStillUsableOverAWeekend() {
        when(feed.fetchTodayXml()).thenThrow(new RuntimeException("down"));
        when(repo.findFirstByCurrencyOrderByRateDateDesc("USD"))
                .thenReturn(Optional.of(new FxRate("USD", LocalDate.of(2026, 12, 4), new BigDecimal("50"), NOW)));
        assertTrue(service(NOW).rate("USD").isPresent());
    }

    @Test
    void noRateAtAllIsNeverInvented() {
        when(feed.fetchTodayXml()).thenThrow(new RuntimeException("down"));
        when(repo.findFirstByCurrencyOrderByRateDateDesc("EUR")).thenReturn(Optional.empty());
        assertTrue(service(NOW).rate("EUR").isEmpty());
    }

    @Test
    void tryIsRateOneWithoutFetching() {
        Optional<TcmbFxService.Rate> r = service(NOW).rate("TRY");
        assertEquals(BigDecimal.ONE, r.orElseThrow().rate());
        verifyNoInteractions(feed);
    }

    @Test
    void fetchIsCachedForThirtyMinutes() throws Exception {
        when(feed.fetchTodayXml()).thenReturn(xml());
        when(repo.findFirstByCurrencyOrderByRateDateDesc("USD")).thenReturn(Optional.empty());
        TcmbFxService s = service(NOW);
        s.rate("USD");
        s.rate("USD");
        verify(feed, times(1)).fetchTodayXml();
    }

    @Test
    void roundsUpToKurus() {
        assertEquals(new BigDecimal("5227.20"), TcmbFxService.toTry(new BigDecimal("102.40"), new BigDecimal("51.0468"), BigDecimal.ZERO));
    }
}
