package com.waylo.flightseatinventoryservice.domain;

import jakarta.persistence.*;

import java.io.Serializable;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

/** Last good TCMB ForexSelling per currency and day (DUFFEL-ADAPTER-CONTRACT.md 2.4), already divided by Unit. */
@Entity
@Table(name = "fx_rates")
@IdClass(FxRate.Key.class)
public class FxRate {

    /** Composite id (currency, rate_date). */
    public static class Key implements Serializable {
        private String currency;
        private LocalDate rateDate;

        public Key() {}

        public Key(String currency, LocalDate rateDate) {
            this.currency = currency;
            this.rateDate = rateDate;
        }

        @Override
        public boolean equals(Object o) {
            return o instanceof Key k && java.util.Objects.equals(currency, k.currency)
                    && java.util.Objects.equals(rateDate, k.rateDate);
        }

        @Override
        public int hashCode() { return java.util.Objects.hash(currency, rateDate); }
    }

    @Id
    @Column(name = "currency", length = 3)
    private String currency;

    @Id
    @Column(name = "rate_date")
    private LocalDate rateDate;

    @Column(name = "forex_selling", nullable = false, precision = 14, scale = 6)
    private BigDecimal forexSelling;

    @Column(name = "fetched_at", nullable = false)
    private Instant fetchedAt;

    public FxRate() {}

    public FxRate(String currency, LocalDate rateDate, BigDecimal forexSelling, Instant fetchedAt) {
        this.currency = currency;
        this.rateDate = rateDate;
        this.forexSelling = forexSelling;
        this.fetchedAt = fetchedAt;
    }

    public String getCurrency() { return currency; }
    public LocalDate getRateDate() { return rateDate; }
    public BigDecimal getForexSelling() { return forexSelling; }
    public Instant getFetchedAt() { return fetchedAt; }
}
