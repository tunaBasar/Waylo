package com.waylo.crmservice.service;

import com.waylo.crmservice.client.BusFareClient;
import com.waylo.crmservice.client.FlightFareClient;
import com.waylo.crmservice.domain.PriceAlert;
import feign.FeignException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;

/**
 * The current lowest per-passenger price of an alert's route and date, the same number the result pages show
 * (flight / bus fare calendar with days=1).
 */
@Component
public class FareLookup {

    private static final Logger log = LoggerFactory.getLogger(FareLookup.class);

    public enum Kind { OK, CLIENT_ERROR, UNAVAILABLE }

    /** OK: minPrice / currency are null when nothing is on sale. CLIENT_ERROR: 4xx. UNAVAILABLE: 5xx, timeout, I/O. */
    public record Quote(Kind kind, BigDecimal minPrice, String currency) {
        public static Quote ok(BigDecimal minPrice, String currency) {
            return new Quote(Kind.OK, minPrice == null ? null : minPrice.setScale(2, RoundingMode.HALF_UP),
                    minPrice == null ? null : currency);
        }
    }

    private final FlightFareClient flights;
    private final BusFareClient buses;

    public FareLookup(FlightFareClient flights, BusFareClient buses) {
        this.flights = flights;
        this.buses = buses;
    }

    public Quote current(PriceAlert.Vertical vertical, String origin, String destination, LocalDate date, int adults) {
        try {
            if (vertical == PriceAlert.Vertical.FLIGHT) {
                FlightFareClient.Envelope<List<FlightFareClient.FareDay>> r = flights.calendar(origin, destination, date, 1, adults);
                FlightFareClient.FareDay d = r == null || r.data() == null ? null : r.data().stream()
                        .filter(x -> Objects.equals(date, x.date())).findFirst().orElse(null);
                return d == null ? Quote.ok(null, null) : Quote.ok(d.minPrice(), d.currency());
            }
            BusFareClient.Envelope<List<BusFareClient.FareDay>> r = buses.calendar(origin, destination, date, 1);
            BusFareClient.FareDay d = r == null || r.data() == null ? null : r.data().stream()
                    .filter(x -> Objects.equals(date, x.date())).findFirst().orElse(null);
            return d == null ? Quote.ok(null, null) : Quote.ok(d.minPrice(), d.currency());
        } catch (FeignException e) {
            if (e.status() >= 400 && e.status() < 500) {
                log.info("Fare lookup {} {}->{} {} rejected: HTTP {}", vertical, origin, destination, date, e.status());
                return new Quote(Kind.CLIENT_ERROR, null, null);
            }
            log.warn("Fare lookup {} {}->{} {} unavailable: {}", vertical, origin, destination, date, e.getMessage());
            return new Quote(Kind.UNAVAILABLE, null, null);
        } catch (RuntimeException e) {
            log.warn("Fare lookup {} {}->{} {} failed: {}", vertical, origin, destination, date, e.getMessage());
            return new Quote(Kind.UNAVAILABLE, null, null);
        }
    }
}
