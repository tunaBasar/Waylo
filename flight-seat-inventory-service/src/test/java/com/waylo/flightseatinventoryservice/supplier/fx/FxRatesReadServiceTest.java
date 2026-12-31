package com.waylo.flightseatinventoryservice.supplier.fx;

import com.waylo.flightseatinventoryservice.domain.FxRate;
import com.waylo.flightseatinventoryservice.repository.FxRateRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** DECISIONS-3112-CONTRACT 9.2: display rates, the 4 day limit, nothing invented. */
class FxRatesReadServiceTest {

    static final Instant NOW = Instant.parse("2026-12-31T09:00:00Z");
    final FxRateRepository repo = mock(FxRateRepository.class);

    @SuppressWarnings("unchecked")
    FxRatesReadService service(TcmbFxService live) {
        ObjectProvider<TcmbFxService> p = mock(ObjectProvider.class);
        when(p.getIfAvailable()).thenReturn(live);
        return new FxRatesReadService(repo, p, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    static FxRate row(String cur, String date, String rate) {
        return new FxRate(cur, LocalDate.parse(date), new BigDecimal(rate), NOW);
    }

    @Test
    void storedRatesWithinFourDaysAreShownOlderOnesAndMissingOnesAreNot() {
        when(repo.findFirstByCurrencyOrderByRateDateDesc("EUR")).thenReturn(Optional.of(row("EUR", "2026-12-27", "53.100000")));
        when(repo.findFirstByCurrencyOrderByRateDateDesc("USD")).thenReturn(Optional.of(row("USD", "2026-12-26", "51.000000")));
        when(repo.findFirstByCurrencyOrderByRateDateDesc("GBP")).thenReturn(Optional.empty());
        var r = service(null).current();
        assertEquals(4, r.maxAgeDays());
        assertEquals(1, r.rates().size());
        assertEquals("EUR", r.rates().get(0).currency());
        assertEquals(new BigDecimal("53.100000"), r.rates().get(0).tryPerUnit());
        assertEquals(LocalDate.of(2026, 12, 27), r.rates().get(0).date());
    }

    @Test
    void liveServiceIsAskedWhenTheAdapterRuns() {
        TcmbFxService live = mock(TcmbFxService.class);
        when(live.rate("EUR")).thenReturn(Optional.of(new TcmbFxService.Rate("EUR", new BigDecimal("53.5"), LocalDate.of(2026, 12, 31))));
        when(live.rate("USD")).thenReturn(Optional.empty());
        when(live.rate("GBP")).thenReturn(Optional.of(new TcmbFxService.Rate("GBP", BigDecimal.ZERO, LocalDate.of(2026, 12, 31))));
        var r = service(live).current();
        assertEquals(1, r.rates().size());
        assertEquals("EUR", r.rates().get(0).currency());
        verifyNoInteractions(repo);
    }
}
