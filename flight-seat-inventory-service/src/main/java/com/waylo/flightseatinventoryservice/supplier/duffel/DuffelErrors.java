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

    /** i2-4: one offer of the request was booked (by anybody): every other offer of it is dead, never passenger data. */
    public static boolean requestBooked(DuffelApiException e) {
        String code = e.code() == null ? "" : e.code().toLowerCase(Locale.ROOT);
        return code.equals("offer_request_already_booked") || code.equals("offer_already_booked");
    }

    /** i2-4 live 01.01: the airline takes no hold orders for this offer (BA in Duffel test mode): hold locally, pay instant. */
    public static boolean holdNotOffered(DuffelApiException e) {
        String code = e.code() == null ? "" : e.code().toLowerCase(Locale.ROOT);
        return code.equals("invalid_order_create_type") || code.equals("order_type_not_supported");
    }

    private static final java.util.Map<String, String> FIELD_TR = java.util.Map.ofEntries(
            java.util.Map.entry("born_on", "doğum tarihi"), java.util.Map.entry("given_name", "ad"),
            java.util.Map.entry("family_name", "soyadı"), java.util.Map.entry("gender", "cinsiyet"),
            java.util.Map.entry("title", "hitap"), java.util.Map.entry("email", "e-posta"),
            java.util.Map.entry("phone_number", "telefon"), java.util.Map.entry("identity_documents", "pasaport veya kimlik belgesi"),
            java.util.Map.entry("unique_identifier", "belge numarası"), java.util.Map.entry("expires_on", "belgenin son geçerlilik tarihi"),
            java.util.Map.entry("issuing_country_code", "belgeyi veren ülke"), java.util.Map.entry("infant_passenger_id", "bebeğin eşlik eden yetişkini"));
    private static final java.util.Map<String, String> TYPE_TR = java.util.Map.of("ADULT", "yetişkin", "CHILD", "çocuk", "INFANT", "bebek");
    private static final java.util.regex.Pattern PASSENGER_POINTER = java.util.regex.Pattern.compile("passengers/(\\d+)(?:/([a-z_]+))?(?:/\\d+)?(?:/([a-z_]+))?");

    /**
     * i2-4 (4): "Yolcu 3 (bebek): doğum tarihi" from Duffel's source.pointer ("/data/passengers/2/born_on"); types: the
     * passenger types in the order sent (ADULT/CHILD/INFANT), may be empty. Null when the pointer names no passenger.
     */
    static String passengerField(String pointer, java.util.List<String> types) {
        if (pointer == null) return null;
        java.util.regex.Matcher m = PASSENGER_POINTER.matcher(pointer);
        if (!m.find()) {
            String f = FIELD_TR.get(pointer.replaceAll(".*/", ""));
            return f == null ? null : f;
        }
        int i = Integer.parseInt(m.group(1));
        String field = m.group(3) != null ? m.group(3) : m.group(2);
        String label = field == null ? null : FIELD_TR.getOrDefault(field, null);
        String type = types != null && i < types.size() ? TYPE_TR.get(types.get(i)) : null;
        String who = "Yolcu " + (i + 1) + (type == null ? "" : " (" + type + ")");
        return label == null ? who : who + ": " + label;
    }

    public static RuntimeException map(DuffelApiException e) {
        return map(e, java.util.List.of());
    }

    public static RuntimeException map(DuffelApiException e, java.util.List<String> passengerTypes) {
        String code = e.code() == null ? "" : e.code().toLowerCase(Locale.ROOT);
        String type = e.type() == null ? "" : e.type().toLowerCase(Locale.ROOT);
        if (e.unavailable()) {
            return new ServiceUnavailableException("SUPPLIER_UNAVAILABLE", "Havayoluna şu an ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.", e);
        }
        if (requestBooked(e)) {
            // i2-4 (2): somebody booked another offer of the same search; this one is dead like an expired one
            log.info("Duffel offer request already booked [{}]", e.code());
            return new ConflictException("OFFER_EXPIRED", "Teklifin süresi doldu. Lütfen yeniden arama yapın.");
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
            // code and pointer only: Duffel's message may repeat a name or a number (no personal data in the log)
            log.warn("Duffel rejected passenger data [{}] at {}", e.code(), e.pointer());
            String where = passengerField(e.pointer(), passengerTypes);
            return new BusinessRuleException("PASSENGER_DATA_INVALID", where == null
                    ? "Yolcu bilgileri havayolu tarafından kabul edilmedi. Lütfen bilgileri kontrol edin."
                    : "Havayolu bu bilgiyi kabul etmedi: " + where + ". Lütfen kontrol edin.");
        }
        return new ServiceUnavailableException("SUPPLIER_UNAVAILABLE", "Havayoluna şu an ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.", e);
    }
}
