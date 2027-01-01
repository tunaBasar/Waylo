package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.PriceAlert;
import com.waylo.crmservice.dto.PriceAlertDtos.CreateResult;
import com.waylo.crmservice.dto.PriceAlertDtos.PriceAlertRequest;
import com.waylo.crmservice.dto.PriceAlertDtos.PriceAlertResponse;
import com.waylo.crmservice.exception.BusinessRuleException;
import com.waylo.crmservice.exception.InvalidRequestException;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import com.waylo.crmservice.repository.PriceAlertRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;

/** Price alerts, own data only (SEARCH-DISCOVERY-CONTRACT.md section 18.1). The caller's id comes from the gateway. */
@Service
public class PriceAlertService {

    public static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");
    static final int MAX_ACTIVE = 10;
    static final int MAX_DAYS_AHEAD = 330;
    static final int EXPIRED_VISIBLE_DAYS = 30;
    static final String INVALID = "PRICE_ALERT_INVALID";

    private final PriceAlertRepository alerts;
    private final FareLookup fares;

    public PriceAlertService(PriceAlertRepository alerts, FareLookup fares) {
        this.alerts = alerts;
        this.fares = fares;
    }

    /** ACTIVE first (travel date ascending), then EXPIRED whose travel date is within the last 30 days (newest first). */
    @Transactional(readOnly = true)
    public List<PriceAlertResponse> list(UUID customerId) {
        LocalDate today = LocalDate.now(ISTANBUL);
        List<PriceAlert> all = alerts.findByCustomerId(customerId);
        Stream<PriceAlert> active = all.stream().filter(a -> a.getStatus() == PriceAlert.Status.ACTIVE)
                .sorted(Comparator.comparing(PriceAlert::getTravelDate).thenComparing(PriceAlert::getCreatedAt));
        Stream<PriceAlert> expired = all.stream().filter(a -> a.getStatus() == PriceAlert.Status.EXPIRED)
                .filter(a -> !a.getTravelDate().isBefore(today.minusDays(EXPIRED_VISIBLE_DAYS)))
                .sorted(Comparator.comparing(PriceAlert::getTravelDate).reversed());
        return Stream.concat(active, expired).map(PriceAlertResponse::of).toList();
    }

    /** Idempotent create: the same key returns the existing ACTIVE alert (created = false). */
    @Transactional
    public CreateResult create(UUID customerId, PriceAlertRequest req) {
        if (req == null) throw invalid("İstek gövdesi eksik.");
        PriceAlert.Vertical vertical = vertical(req.vertical());
        if (vertical == PriceAlert.Vertical.HOTEL) return createHotel(customerId, req);
        String origin = place(vertical, req.origin());
        String destination = place(vertical, req.destination());
        String originKey = PlaceKeys.fold(origin);
        String destinationKey = PlaceKeys.fold(destination);
        if (originKey.equals(destinationKey)) throw invalid("Kalkış ve varış aynı olamaz.");
        int adults = adults(vertical, req.adults());
        LocalDate travelDate = travelDate(req.travelDate());

        Optional<PriceAlert> existing = alerts.findByCustomerIdAndVerticalAndOriginKeyAndDestinationKeyAndTravelDateAndAdults(
                customerId, vertical, originKey, destinationKey, travelDate, adults);
        if (existing.isPresent()) {
            if (existing.get().getStatus() != PriceAlert.Status.ACTIVE) throw invalid("Bu alarmın süresi doldu.");
            return new CreateResult(PriceAlertResponse.of(existing.get()), false);
        }
        if (alerts.countByCustomerIdAndStatus(customerId, PriceAlert.Status.ACTIVE) >= MAX_ACTIVE) {
            throw new BusinessRuleException("PRICE_ALERT_LIMIT", "En fazla " + MAX_ACTIVE + " aktif fiyat alarmınız olabilir.");
        }
        PriceAlert alert = new PriceAlert(customerId, vertical, origin, destination, originKey, destinationKey,
                travelDate, adults, Instant.now());
        // Best effort: a failed or rejected lookup leaves the baseline null (the job sets it later).
        FareLookup.Quote q = fares.current(vertical, origin, destination, travelDate, adults);
        if (q.kind() == FareLookup.Kind.OK && q.minPrice() != null) {
            alert.setBaselinePrice(q.minPrice());
            alert.setLastPrice(q.minPrice());
            alert.setCurrency(q.currency());
        }
        if (q.kind() == FareLookup.Kind.OK) alert.setLastCheckedAt(Instant.now());
        return new CreateResult(PriceAlertResponse.of(alerts.save(alert)), true);
    }

    /**
     * D130: a hotel stay alert. City (origin) or one hotel, exact dates, the party and rooms, an optional wished total.
     * The unique key is the city, the hotel (or "*"), the dates, rooms and the party, so the same stay is one alert.
     */
    private CreateResult createHotel(UUID customerId, PriceAlertRequest req) {
        String city = place(PriceAlert.Vertical.BUS, req.origin());
        LocalDate checkIn = travelDate(req.travelDate());
        LocalDate checkOut;
        try {
            checkOut = LocalDate.parse(req.checkOut() == null ? "" : req.checkOut().trim());
        } catch (DateTimeParseException e) {
            throw invalid("Çıkış tarihi geçersiz (YYYY-AA-GG).");
        }
        long nights = java.time.temporal.ChronoUnit.DAYS.between(checkIn, checkOut);
        if (nights < 1 || nights > 30) throw invalid("Konaklama 1 ile 30 gece arasında olmalı.");
        int adults = req.adults() == null ? 2 : req.adults();
        if (adults < 1 || adults > 10) throw invalid("Yetişkin sayısı 1 ile 10 arasında olmalı.");
        int rooms = req.rooms() == null ? 1 : req.rooms();
        if (rooms < 1 || rooms > 10 || rooms > adults) throw invalid("Oda sayısı 1 ile yetişkin sayısı arasında olmalı.");
        List<Integer> ages = req.childrenAges() == null ? List.of() : req.childrenAges();
        if (ages.size() > 10 || ages.stream().anyMatch(a -> a == null || a < 0 || a > 17)) throw invalid("Çocuk yaşları 0 ile 17 arasında olmalı.");
        if (req.wishedPrice() != null && req.wishedPrice().signum() <= 0) throw invalid("İstenen fiyat sıfırdan büyük olmalı.");
        String hotelName = req.hotelId() == null ? "*" : (req.hotelName() == null || req.hotelName().isBlank() ? req.hotelId().toString() : req.hotelName().trim());
        if (hotelName.length() > 150) hotelName = hotelName.substring(0, 150);
        String agesText = ages.stream().map(String::valueOf).collect(java.util.stream.Collectors.joining(","));
        String destinationKey = (req.hotelId() == null ? "*" : req.hotelId().toString()) + "|" + checkOut + "|" + rooms + "|" + agesText;
        String originKey = PlaceKeys.fold(city);
        Optional<PriceAlert> existing = alerts.findByCustomerIdAndVerticalAndOriginKeyAndDestinationKeyAndTravelDateAndAdults(
                customerId, PriceAlert.Vertical.HOTEL, originKey, destinationKey, checkIn, adults);
        if (existing.isPresent()) {
            if (existing.get().getStatus() != PriceAlert.Status.ACTIVE) throw invalid("Bu alarmın süresi doldu.");
            return new CreateResult(PriceAlertResponse.of(existing.get()), false);
        }
        if (alerts.countByCustomerIdAndStatus(customerId, PriceAlert.Status.ACTIVE) >= MAX_ACTIVE) {
            throw new BusinessRuleException("PRICE_ALERT_LIMIT", "En fazla " + MAX_ACTIVE + " aktif fiyat alarmınız olabilir.");
        }
        PriceAlert alert = new PriceAlert(customerId, PriceAlert.Vertical.HOTEL, city, hotelName, originKey, destinationKey,
                checkIn, adults, Instant.now());
        alert.setHotelId(req.hotelId());
        alert.setCheckOut(checkOut);
        alert.setRooms(rooms);
        alert.setChildrenAges(agesText.isEmpty() ? null : agesText);
        alert.setWishedPrice(req.wishedPrice() == null ? null : req.wishedPrice().setScale(2, java.math.RoundingMode.HALF_UP));
        // Best effort, like flights and buses: the price seen now becomes the baseline; the job sets it otherwise.
        FareLookup.Quote q = fares.hotel(alert);
        if (q.kind() == FareLookup.Kind.OK && q.minPrice() != null) {
            alert.setBaselinePrice(q.minPrice());
            alert.setLastPrice(q.minPrice());
            alert.setCurrency(q.currency());
        }
        if (q.kind() == FareLookup.Kind.OK) alert.setLastCheckedAt(Instant.now());
        return new CreateResult(PriceAlertResponse.of(alerts.save(alert)), true);
    }

    /** Own alerts only: another customer's id is 404. */
    @Transactional
    public void delete(UUID customerId, UUID id) {
        if (alerts.deleteByIdAndCustomerId(id, customerId) == 0) {
            throw new ResourceNotFoundException("Price alert", "id", id);
        }
    }

    private static PriceAlert.Vertical vertical(String v) {
        if (v == null) throw invalid("Alarm türü zorunlu (FLIGHT, BUS veya HOTEL).");
        try {
            return PriceAlert.Vertical.valueOf(v.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw invalid("Bilinmeyen alarm türü: FLIGHT, BUS veya HOTEL olmalı.");
        }
    }

    /** Flights: IATA code, trimmed and upper case (3 letters). Buses: the city as typed, trimmed (at most 64). */
    private static String place(PriceAlert.Vertical vertical, String raw) {
        if (raw == null || raw.isBlank()) throw invalid("Kalkış ve varış zorunlu.");
        String v = raw.trim();
        if (vertical == PriceAlert.Vertical.FLIGHT) {
            v = v.toUpperCase(Locale.ROOT);
            if (!v.matches("[A-Z]{3}")) throw invalid("Havalimanı kodu 3 harf olmalı.");
        } else if (v.length() > 64) {
            throw invalid("Şehir adı en fazla 64 karakter olabilir.");
        }
        return v;
    }

    private static int adults(PriceAlert.Vertical vertical, Integer adults) {
        int n = adults == null ? 1 : adults;
        if (vertical == PriceAlert.Vertical.FLIGHT && (n < 1 || n > 9)) throw invalid("Yolcu sayısı 1 ile 9 arasında olmalı.");
        if (vertical == PriceAlert.Vertical.BUS && n != 1) throw invalid("Otobüs alarmları tek yolcu içindir.");
        return n;
    }

    private static LocalDate travelDate(String raw) {
        if (raw == null || raw.isBlank()) throw invalid("Seyahat tarihi zorunlu.");
        LocalDate d;
        try {
            d = LocalDate.parse(raw.trim());
        } catch (DateTimeParseException e) {
            throw invalid("Seyahat tarihi geçersiz (YYYY-AA-GG).");
        }
        LocalDate today = LocalDate.now(ISTANBUL);
        if (d.isBefore(today) || d.isAfter(today.plusDays(MAX_DAYS_AHEAD))) {
            throw invalid("Tarih bugün ile " + MAX_DAYS_AHEAD + " gün sonrası arasında olmalı.");
        }
        return d;
    }

    private static InvalidRequestException invalid(String message) {
        return new InvalidRequestException(INVALID, message);
    }
}
