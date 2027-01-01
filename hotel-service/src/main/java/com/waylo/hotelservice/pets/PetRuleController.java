package com.waylo.hotelservice.pets;

import com.waylo.hotelservice.amenity.AmenityValidationException;
import com.waylo.hotelservice.dto.ApiResponse;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.security.HotelAccessGuard;
import jakarta.persistence.EntityManager;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * D143: a hotel's pet rule (public read, partner write). Null fields mean the hotel has not said it; the clients then
 * write "Kuralı otele sorun" and prefill the special request. The fee is paid at the hotel and is not in our price.
 */
@RestController
@RequestMapping("/api/hotels")
public class PetRuleController {

    /** maxKg null = not stated; feePerNight in TRY, null = not stated, 0 = free. */
    public record PetRule(Integer maxKg, String kinds, BigDecimal feePerNight, String rooms, Instant updatedAt) {}

    private static final Pattern BAD = Pattern.compile("[<>]|https?://|www\\.", Pattern.CASE_INSENSITIVE);

    private final EntityManager em;
    private final HotelAccessGuard accessGuard;

    public PetRuleController(EntityManager em, HotelAccessGuard accessGuard) {
        this.em = em;
        this.accessGuard = accessGuard;
    }

    @GetMapping("/{hotelId}/pet-rule")
    @Transactional(readOnly = true)
    public ResponseEntity<ApiResponse<PetRule>> get(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                    @RequestHeader(value = "X-User-Role", required = false) String role,
                                                    @PathVariable UUID hotelId) {
        accessGuard.requireReadable(userId, role, hotelId);
        return ResponseEntity.ok(ApiResponse.of(read(hotelId)));
    }

    @PutMapping("/{hotelId}/pet-rule")
    @Transactional
    public ResponseEntity<ApiResponse<PetRule>> put(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                    @PathVariable UUID hotelId, @RequestBody PetRule body) {
        accessGuard.requireHotelManage(userId, hotelId);
        PetRule clean = clean(body);
        int n = em.createNativeQuery("UPDATE hotels SET pet_max_kg = :kg, pet_kinds = :kinds, pet_fee_per_night = :fee, "
                        + "pet_rooms = :rooms, pet_rule_updated_at = now() WHERE id = :id")
                .setParameter("kg", clean.maxKg()).setParameter("kinds", clean.kinds())
                .setParameter("fee", clean.feePerNight()).setParameter("rooms", clean.rooms())
                .setParameter("id", hotelId).executeUpdate();
        if (n == 0) throw new ResourceNotFoundException("Hotel", "id", hotelId);
        if (refused(clean)) {
            // o3: "no pets" switches the amenity off, so filter, card and page tell one truth
            em.createNativeQuery("UPDATE hotels SET amenity_codes = array_remove(amenity_codes, 'pets_allowed') WHERE id = :id")
                    .setParameter("id", hotelId).executeUpdate();
        }
        return ResponseEntity.ok(ApiResponse.of(read(hotelId), "Pet rule saved"));
    }

    /** Animals "Yok": the hotel says no pets (the client reads "Evcil hayvan kabul edilmez."). */
    static boolean refused(PetRule r) {
        return r != null && r.kinds() != null && r.kinds().strip().toLowerCase(java.util.Locale.ROOT).matches("^yok\\b.*");
    }

    static PetRule clean(PetRule b) {
        if (b == null) return new PetRule(null, null, null, null, null);
        if (b.maxKg() != null && (b.maxKg() < 1 || b.maxKg() > 100)) throw invalid("maxKg 1..100");
        if (b.feePerNight() != null && (b.feePerNight().signum() < 0 || b.feePerNight().compareTo(new BigDecimal("100000")) > 0)) {
            throw invalid("feePerNight 0..100000");
        }
        return new PetRule(b.maxKg(), text(b.kinds(), 120), b.feePerNight() == null ? null : b.feePerNight().setScale(2, java.math.RoundingMode.HALF_UP),
                text(b.rooms(), 200), null);
    }

    private static String text(String v, int max) {
        if (v == null || v.isBlank()) return null;
        String t = v.strip().replaceAll("\\s+", " ");
        if (t.length() > max || BAD.matcher(t).find()) throw invalid("text too long or with a link");
        return t;
    }

    private static AmenityValidationException invalid(String why) {
        return new AmenityValidationException("INVALID_PET_RULE", why);
    }

    private PetRule read(UUID hotelId) {
        List<?> rows = em.createNativeQuery("SELECT pet_max_kg, pet_kinds, pet_fee_per_night, pet_rooms, pet_rule_updated_at FROM hotels WHERE id = :id")
                .setParameter("id", hotelId).getResultList();
        if (rows.isEmpty()) throw new ResourceNotFoundException("Hotel", "id", hotelId);
        Object[] r = (Object[]) rows.get(0);
        return new PetRule(r[0] == null ? null : ((Number) r[0]).intValue(), (String) r[1], (BigDecimal) r[2], (String) r[3], instant(r[4]));
    }

    private static Instant instant(Object v) {
        if (v instanceof Instant i) return i;
        if (v instanceof OffsetDateTime o) return o.toInstant();
        if (v instanceof java.sql.Timestamp ts) return ts.toInstant();
        return null;
    }
}
