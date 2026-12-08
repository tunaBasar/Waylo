package com.waylo.flightseatinventoryservice.supplier.duffel;

import com.waylo.flightseatinventoryservice.exception.BusinessRuleException;
import com.waylo.flightseatinventoryservice.exception.ConflictException;
import com.waylo.flightseatinventoryservice.exception.ServiceUnavailableException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.Locale;

/** Duffel error -> Waylo error (DUFFEL-ADAPTER-CONTRACT.md 3.3, "Error mapping"). */
public final class DuffelErrors {

    private static final Logger log = LoggerFactory.getLogger(DuffelErrors.class);

    private DuffelErrors() {}

    public static RuntimeException map(DuffelApiException e) {
        String code = e.code() == null ? "" : e.code().toLowerCase(Locale.ROOT);
        String type = e.type() == null ? "" : e.type().toLowerCase(Locale.ROOT);
        if (e.unavailable()) {
            return new ServiceUnavailableException("SUPPLIER_UNAVAILABLE", "Havayoluna şu an ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.", e);
        }
        if (code.equals("offer_no_longer_available") || code.equals("offer_expired") || code.equals("offer_not_found")
                || (e.status() == 404 && code.startsWith("offer")) || code.equals("not_found")) {
            return new ConflictException("OFFER_EXPIRED", "Teklifin süresi doldu. Lütfen yeniden arama yapın.");
        }
        if (code.equals("price_changed")) {
            return new ConflictException("FARE_CHANGED", "Uçuşun fiyatı değişti.");
        }
        if (code.equals("schedule_changed")) {
            return new ConflictException("SCHEDULE_CHANGED", "Uçuşun saatleri değişti.");
        }
        if (code.contains("balance")) {
            return new BusinessRuleException("SUPPLIER_BALANCE_INSUFFICIENT", "Tedarikçi bakiyesi yetersiz.");
        }
        if (type.equals("validation_error") || e.status() == 422 || e.status() == 400) {
            // Duffel's own text stays in the log; the user gets a Turkish message
            log.warn("Duffel rejected passenger data [{}]: {}", e.code(), e.getMessage());
            return new BusinessRuleException("PASSENGER_DATA_INVALID",
                    "Yolcu bilgileri havayolu tarafından kabul edilmedi. Lütfen bilgileri kontrol edin.");
        }
        return new ServiceUnavailableException("SUPPLIER_UNAVAILABLE", "Havayoluna şu an ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.", e);
    }
}
