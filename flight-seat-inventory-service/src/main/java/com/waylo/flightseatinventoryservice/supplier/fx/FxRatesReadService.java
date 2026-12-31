package com.waylo.flightseatinventoryservice.supplier.fx;

import com.waylo.flightseatinventoryservice.repository.FxRateRepository;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * DECISIONS-3112-CONTRACT 9.2: the stored TCMB rates for the customer price display (EUR, USD, GBP). Read only, the
 * payment stays in lira. When the Duffel adapter runs, its TcmbFxService refreshes the table first; otherwise the
 * last stored rows are read. A rate older than {@link TcmbFxService#MAX_AGE_DAYS} calendar days is left out, so the
 * screens show no foreign amount instead of an old one.
 */
@Service
public class FxRatesReadService {

    public static final List<String> DISPLAY_CURRENCIES = List.of("EUR", "USD", "GBP");

    /** One display rate: lira for one unit of the currency, and the TCMB date. */
    public record DisplayRate(String currency, BigDecimal tryPerUnit, LocalDate date) {}

    /** Answer of GET /api/fx-rates: the usable rates and the age limit the screens apply too. */
    public record DisplayRates(List<DisplayRate> rates, int maxAgeDays) {}

    private final FxRateRepository repository;
    private final ObjectProvider<TcmbFxService> tcmb;
    private final Clock clock;

    public FxRatesReadService(FxRateRepository repository, ObjectProvider<TcmbFxService> tcmb, Clock clock) {
        this.repository = repository;
        this.tcmb = tcmb;
        this.clock = clock;
    }

    public DisplayRates current() {
        TcmbFxService live = tcmb.getIfAvailable();
        LocalDate today = LocalDate.ofInstant(clock.instant(), TcmbFxService.ISTANBUL);
        List<DisplayRate> out = new ArrayList<>();
        for (String cur : DISPLAY_CURRENCIES) {
            Optional<DisplayRate> rate = live != null
                    ? live.rate(cur).map(r -> new DisplayRate(cur, r.rate(), r.date()))
                    : repository.findFirstByCurrencyOrderByRateDateDesc(cur)
                        .filter(r -> !r.getRateDate().isBefore(today.minusDays(TcmbFxService.MAX_AGE_DAYS)))
                        .map(r -> new DisplayRate(cur, r.getForexSelling(), r.getRateDate()));
            rate.filter(r -> r.tryPerUnit() != null && r.tryPerUnit().signum() > 0).ifPresent(out::add);
        }
        return new DisplayRates(out, TcmbFxService.MAX_AGE_DAYS);
    }
}
