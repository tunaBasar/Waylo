package com.waylo.flightseatinventoryservice.supplier.fx;

import com.waylo.flightseatinventoryservice.domain.FxRate;
import com.waylo.flightseatinventoryservice.repository.FxRateRepository;
import com.waylo.flightseatinventoryservice.supplier.duffel.DuffelEnabledCondition;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Service;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * TRY price of supplier money (DUFFEL-ADAPTER-CONTRACT.md 2.4): TCMB ForexSelling / Unit, cached 30 minutes, kept in
 * fx_rates so a restart keeps the last good rate. A rate older than 4 calendar days, or none, gives no rate (the
 * caller hides the offers); a rate is never invented.
 */
@Service
@Conditional(DuffelEnabledCondition.class)
public class TcmbFxService {

    private static final Logger log = LoggerFactory.getLogger(TcmbFxService.class);
    static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");
    static final Duration CACHE = Duration.ofMinutes(30);
    /** fox 08.12: a failed fetch is tried again after 5 minutes, not after the 30 minute cache. */
    static final Duration RETRY_AFTER_FAILURE = Duration.ofMinutes(5);
    static final int MAX_AGE_DAYS = 4;
    private static final DateTimeFormatter TARIH = DateTimeFormatter.ofPattern("dd.MM.yyyy");

    /** Rate in TRY for one unit of the currency, and the TCMB date it belongs to. */
    public record Rate(String currency, BigDecimal rate, LocalDate date) {}

    /** Parsed today.xml: the TCMB date and every currency's ForexSelling / Unit. */
    record Parsed(LocalDate date, Map<String, BigDecimal> rates) {}

    private final TcmbFeed feed;
    private final FxRateRepository repository;
    private final Clock clock;
    private volatile Instant nextFetch;

    public TcmbFxService(TcmbFeed feed, FxRateRepository repository, Clock clock) {
        this.feed = feed;
        this.repository = repository;
        this.clock = clock;
    }

    /** Current usable rate, or empty when none or stale (WARN logged). TRY is rate 1. */
    public Optional<Rate> rate(String currency) {
        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, ISTANBUL);
        if ("TRY".equals(currency)) {
            return Optional.of(new Rate("TRY", BigDecimal.ONE, today));
        }
        refreshIfDue(now);
        Optional<FxRate> stored = repository.findFirstByCurrencyOrderByRateDateDesc(currency);
        if (stored.isEmpty()) {
            log.warn("No TCMB rate for {}: Duffel offers hidden", currency);
            return Optional.empty();
        }
        FxRate r = stored.get();
        if (r.getRateDate().isBefore(today.minusDays(MAX_AGE_DAYS))) {
            log.warn("TCMB rate for {} is from {} (older than {} days): Duffel offers hidden", currency,
                    r.getRateDate(), MAX_AGE_DAYS);
            return Optional.empty();
        }
        return Optional.of(new Rate(currency, r.getForexSelling(), r.getRateDate()));
    }

    /** TRY total = amount x rate x (1 + buffer %), rounded UP to kuruş. */
    public static BigDecimal toTry(BigDecimal amount, BigDecimal rate, BigDecimal bufferPercent) {
        BigDecimal factor = BigDecimal.ONE.add(bufferPercent.movePointLeft(2));
        return amount.multiply(rate).multiply(factor).setScale(2, RoundingMode.UP);
    }

    /** Fetches once when the application is ready, so the first search already has a rate. */
    @org.springframework.context.event.EventListener(org.springframework.boot.context.event.ApplicationReadyEvent.class)
    public void onReady() {
        refreshIfDue(clock.instant());
    }

    /** When the next fetch is due (null before the first one); for the retry rule and its tests. */
    Instant nextFetch() { return nextFetch; }

    synchronized void refreshIfDue(Instant now) {
        if (nextFetch != null && nextFetch.isAfter(now)) return;
        try {
            Parsed p = parse(feed.fetchTodayXml());
            p.rates().forEach((cur, rate) -> repository.save(new FxRate(cur, p.date(), rate, now)));
            nextFetch = now.plus(CACHE);
        } catch (RuntimeException e) {
            nextFetch = now.plus(RETRY_AFTER_FAILURE); // an outage is not hammered, but retried soon
            Throwable root = e;
            while (root.getCause() != null && root.getCause() != root) root = root.getCause();
            log.warn("TCMB rates could not be fetched ({}: {}; root cause {}: {}); the last stored rate is used, retry in {} min",
                    e.getClass().getSimpleName(), e.getMessage(), root.getClass().getSimpleName(), root.getMessage(),
                    RETRY_AFTER_FAILURE.toMinutes());
        }
    }

    /** Parses today.xml bytes with the XML's own declared encoding: Tarih="dd.MM.yyyy", per Currency Unit and ForexSelling. */
    static Parsed parse(byte[] xml) {
        try {
            DocumentBuilderFactory f = DocumentBuilderFactory.newInstance();
            f.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            f.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            f.setExpandEntityReferences(false);
            Document doc = f.newDocumentBuilder().parse(new ByteArrayInputStream(xml));
            Element root = doc.getDocumentElement();
            LocalDate date = LocalDate.parse(root.getAttribute("Tarih"), TARIH);
            Map<String, BigDecimal> rates = new HashMap<>();
            NodeList currencies = root.getElementsByTagName("Currency");
            for (int i = 0; i < currencies.getLength(); i++) {
                Element c = (Element) currencies.item(i);
                String code = c.getAttribute("CurrencyCode").trim().toUpperCase(Locale.ROOT);
                String selling = text(c, "ForexSelling");
                String unit = text(c, "Unit");
                if (code.isEmpty() || selling.isEmpty()) continue;
                BigDecimal u = unit.isEmpty() ? BigDecimal.ONE : new BigDecimal(unit);
                rates.put(code, new BigDecimal(selling).divide(u, 6, RoundingMode.HALF_UP));
            }
            return new Parsed(date, rates);
        } catch (Exception e) {
            throw new IllegalStateException("TCMB XML could not be parsed", e);
        }
    }

    private static String text(Element parent, String tag) {
        NodeList n = parent.getElementsByTagName(tag);
        return n.getLength() == 0 ? "" : n.item(0).getTextContent().trim();
    }
}
