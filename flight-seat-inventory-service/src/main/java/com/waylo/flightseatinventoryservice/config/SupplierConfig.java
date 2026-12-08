package com.waylo.flightseatinventoryservice.config;

import com.waylo.flightseatinventoryservice.supplier.OfferCodec;
import com.waylo.flightseatinventoryservice.supplier.duffel.DuffelOfferCodec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class SupplierConfig {

    @Bean
    public OfferCodec offerCodec(@Value("${waylo.flight.offer-secret}") String secret) {
        return new OfferCodec(secret);
    }

    /** Signed DUFFEL offer ids (DUFFEL-ADAPTER-CONTRACT.md 2.3), same secret as INTERNAL offers. */
    @Bean
    public DuffelOfferCodec duffelOfferCodec(@Value("${waylo.flight.offer-secret}") String secret) {
        return new DuffelOfferCodec(secret);
    }
}
