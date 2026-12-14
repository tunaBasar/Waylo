package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.Traveller;
import com.waylo.crmservice.dto.TravellerDtos.TravellerRequest;
import com.waylo.crmservice.dto.TravellerDtos.TravellerResponse;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import com.waylo.crmservice.exception.TravellerException;
import com.waylo.crmservice.repository.TravellerRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Collator;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/**
 * Saved travellers "Yolcularım" (SAVED-TRAVELLERS-CONTRACT.md 1-2). Own data only: every call is scoped to the caller's
 * customer id, another customer's traveller is 404. Identity numbers are never logged or put in error messages.
 */
@Service
public class TravellerService {

    public static final int MAX_TRAVELLERS = 20;
    static final String LIMIT_MESSAGE = "En fazla 20 yolcu kaydedebilirsiniz.";
    static final String EXISTS_MESSAGE = "Bu yolcu zaten kayıtlı.";

    private static final Locale TR = Locale.forLanguageTag("tr-TR");
    private static final Set<String> COUNTRIES = Set.of(Locale.getISOCountries());
    private static final String NAME_PATTERN = "^[\\p{L} '\\-]+$";

    private final TravellerRepository travellers;
    private final Clock clock;

    @Autowired
    public TravellerService(TravellerRepository travellers) {
        this(travellers, Clock.system(ZoneId.of("Europe/Istanbul")));
    }

    TravellerService(TravellerRepository travellers, Clock clock) {
        this.travellers = travellers;
        this.clock = clock;
    }

    /** Sorted by last use (most recent first, never used last), then last name and first name (Turkish order). */
    @Transactional(readOnly = true)
    public List<TravellerResponse> list(UUID customerId) {
        Collator c = Collator.getInstance(TR);
        Comparator<Traveller> byUse = Comparator.comparing(Traveller::getLastUsedAt,
                Comparator.nullsLast(Comparator.reverseOrder()));
        Comparator<Traveller> order = byUse
                .thenComparing(Traveller::getLastName, c)
                .thenComparing(Traveller::getFirstName, c);
        return travellers.findByCustomerId(customerId).stream().sorted(order).map(TravellerService::toResponse).toList();
    }

    @Transactional
    public TravellerResponse create(UUID customerId, TravellerRequest req) {
        Traveller t = new Traveller(UUID.randomUUID(), customerId, Instant.now(clock));
        apply(t, req);
        if (travellers.countByCustomerId(customerId) >= MAX_TRAVELLERS) {
            throw new TravellerException(HttpStatus.CONFLICT, "TRAVELLER_LIMIT", null, LIMIT_MESSAGE);
        }
        ensureNotDuplicate(customerId, t, null);
        return toResponse(travellers.save(t));
    }

    @Transactional
    public TravellerResponse update(UUID customerId, UUID id, TravellerRequest req) {
        Traveller t = own(customerId, id);
        apply(t, req);
        ensureNotDuplicate(customerId, t, id);
        t.setUpdatedAt(Instant.now(clock));
        return toResponse(travellers.save(t));
    }

    @Transactional
    public void delete(UUID customerId, UUID id) {
        travellers.delete(own(customerId, id));
    }

    /** Sets last_used_at (the clients call it after an order with that traveller). */
    @Transactional
    public void markUsed(UUID customerId, UUID id) {
        Traveller t = own(customerId, id);
        t.setLastUsedAt(Instant.now(clock));
        travellers.save(t);
    }

    /** Same first name, last name and birth date (case and Turkish letters folded): the duplicate key of the contract. */
    public static String duplicateKey(String firstName, String lastName, LocalDate birthDate) {
        return fold(firstName) + "|" + fold(lastName) + "|" + (birthDate == null ? "" : birthDate.toString());
    }

    private static String fold(String s) {
        return s == null ? "" : s.trim().replaceAll("\\s+", " ").toLowerCase(TR);
    }

    private Traveller own(UUID customerId, UUID id) {
        return travellers.findByIdAndCustomerId(id, customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Traveller", "id", id));
    }

    private void ensureNotDuplicate(UUID customerId, Traveller t, UUID selfId) {
        String key = duplicateKey(t.getFirstName(), t.getLastName(), t.getBirthDate());
        boolean exists = travellers.findByCustomerId(customerId).stream()
                .filter(o -> selfId == null || !selfId.equals(o.getId()))
                .anyMatch(o -> key.equals(duplicateKey(o.getFirstName(), o.getLastName(), o.getBirthDate())));
        if (exists) throw new TravellerException(HttpStatus.CONFLICT, "TRAVELLER_EXISTS", null, EXISTS_MESSAGE);
    }

    /** Validates and copies the request (same rules as the booking). */
    void apply(Traveller t, TravellerRequest r) {
        if (r == null) throw TravellerException.invalid("firstName", "Ad zorunludur.");
        t.setFirstName(name("firstName", r.firstName(), "Ad"));
        t.setLastName(name("lastName", r.lastName(), "Soyad"));

        String gender = blankToNull(r.gender());
        if (gender != null) {
            gender = gender.toUpperCase(Locale.ROOT);
            if (!gender.equals("MALE") && !gender.equals("FEMALE")) {
                throw TravellerException.invalid("gender", "Cinsiyet geçersiz.");
            }
        }
        t.setGender(gender);

        LocalDate today = LocalDate.now(clock);
        // Optional: bus passenger cards have no birth date (then no age label and no child/infant fit).
        if (r.birthDate() != null && !r.birthDate().isBefore(today)) {
            throw TravellerException.invalid("birthDate", "Doğum tarihi geçmişte olmalıdır.");
        }
        t.setBirthDate(r.birthDate());

        String nat = blankToNull(r.nationality());
        nat = nat == null ? "TR" : nat.toUpperCase(Locale.ROOT);
        if (!COUNTRIES.contains(nat)) throw TravellerException.invalid("nationality", "Uyruk geçersiz.");
        t.setNationality(nat);

        String type = blankToNull(r.identityType());
        String number = blankToNull(r.identityNumber());
        if (type == null) {
            if (number != null) throw TravellerException.invalid("identityType", "Kimlik türü seçiniz.");
            t.setIdentityType(null);
            t.setIdentityNumber(null);
            t.setPassportCountry(null);
            t.setPassportExpiry(null);
            return;
        }
        type = type.toUpperCase(Locale.ROOT);
        if (TravellerIdentity.TCKN.equals(type)) {
            if (number == null || !TravellerIdentity.validTckn(number)) {
                throw TravellerException.invalid("identityNumber", "T.C. kimlik numarası geçersiz.");
            }
            t.setIdentityType(type);
            t.setIdentityNumber(number);
            t.setPassportCountry(null);
            t.setPassportExpiry(null);
        } else if (TravellerIdentity.PASSPORT.equals(type)) {
            String n = number == null ? "" : number.replace(" ", "").toUpperCase(Locale.ROOT);
            if (!n.matches("[A-Z0-9]{5,30}")) {
                throw TravellerException.invalid("identityNumber", "Pasaport numarası 5 ile 30 arasında harf veya rakam olmalıdır.");
            }
            String country = blankToNull(r.passportCountry());
            country = country == null ? null : country.toUpperCase(Locale.ROOT);
            if (country == null || !COUNTRIES.contains(country)) {
                throw TravellerException.invalid("passportCountry", "Pasaportu veren ülke geçersiz.");
            }
            if (r.passportExpiry() == null) {
                throw TravellerException.invalid("passportExpiry", "Pasaport geçerlilik tarihi zorunludur.");
            }
            t.setIdentityType(type);
            t.setIdentityNumber(n);
            t.setPassportCountry(country);
            t.setPassportExpiry(r.passportExpiry());
        } else {
            throw TravellerException.invalid("identityType", "Kimlik türü geçersiz.");
        }
    }

    private static String name(String field, String value, String label) {
        String v = value == null ? "" : value.trim().replaceAll("\\s+", " ");
        if (v.isEmpty()) throw TravellerException.invalid(field, label + " zorunludur.");
        if (v.length() > 80) throw TravellerException.invalid(field, label + " en fazla 80 karakter olabilir.");
        if (!v.matches(NAME_PATTERN)) throw TravellerException.invalid(field, label + " yalnızca harf içerebilir.");
        return v;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    static TravellerResponse toResponse(Traveller t) {
        return new TravellerResponse(t.getId(), t.getFirstName(), t.getLastName(), t.getGender(), t.getBirthDate(),
                t.getNationality(), t.getIdentityType(), t.getIdentityNumber(),
                TravellerIdentity.mask(t.getIdentityType(), t.getIdentityNumber()), t.getPassportCountry(),
                t.getPassportExpiry(), t.getLastUsedAt(), t.getCreatedAt(), t.getUpdatedAt());
    }
}
