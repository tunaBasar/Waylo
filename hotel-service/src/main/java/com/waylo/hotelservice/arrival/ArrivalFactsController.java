package com.waylo.hotelservice.arrival;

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

import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * D142: check-in hour and the hotel's phone for guests, entered by the hotel (public read, partner write). Both feed the
 * booking document and the guest version "Misafire gönder"; null leaves the line out.
 * D149 (V31): check-in until, check-out until and a deposit for extras (YES / NO / null = not stated, with an amount
 * text only for YES). Shown on the hotel page, the offer, the order, the document and the mail; null is never guessed.
 */
@RestController
@RequestMapping("/api/hotels")
public class ArrivalFactsController {

    public record ArrivalFacts(String checkInFrom, String phone, String checkInUntil, String checkOutUntil,
                               String extrasDeposit, String extrasDepositText) {
        /** D142 shape (check-in from and phone only). */
        public ArrivalFacts(String checkInFrom, String phone) {
            this(checkInFrom, phone, null, null, null, null);
        }
    }

    static final int DEPOSIT_TEXT_MAX = 120;

    static final Pattern HOUR = Pattern.compile("^([01][0-9]|2[0-3]):[0-5][0-9]$");
    static final Pattern PHONE = Pattern.compile("^\\+?[0-9 ()-]{7,30}$");

    private final EntityManager em;
    private final HotelAccessGuard accessGuard;

    public ArrivalFactsController(EntityManager em, HotelAccessGuard accessGuard) {
        this.em = em;
        this.accessGuard = accessGuard;
    }

    @GetMapping("/{hotelId}/arrival-facts")
    @Transactional(readOnly = true)
    public ResponseEntity<ApiResponse<ArrivalFacts>> get(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                         @RequestHeader(value = "X-User-Role", required = false) String role,
                                                         @PathVariable UUID hotelId) {
        accessGuard.requireReadable(userId, role, hotelId);
        return ResponseEntity.ok(ApiResponse.of(read(hotelId)));
    }

    @PutMapping("/{hotelId}/arrival-facts")
    @Transactional
    public ResponseEntity<ApiResponse<ArrivalFacts>> put(@RequestHeader(value = "X-User-Id", required = false) UUID userId,
                                                         @PathVariable UUID hotelId, @RequestBody ArrivalFacts body) {
        accessGuard.requireHotelManage(userId, hotelId);
        ArrivalFacts c = clean(body);
        int n = em.createNativeQuery("UPDATE hotels SET check_in_from = :h, guest_phone = :p, check_in_until = :u, "
                        + "check_out_until = :o, extras_deposit = :d, extras_deposit_text = :dt WHERE id = :id")
                .setParameter("h", c.checkInFrom()).setParameter("p", c.phone()).setParameter("u", c.checkInUntil())
                .setParameter("o", c.checkOutUntil()).setParameter("d", c.extrasDeposit()).setParameter("dt", c.extrasDepositText())
                .setParameter("id", hotelId).executeUpdate();
        if (n == 0) throw new ResourceNotFoundException("Hotel", "id", hotelId);
        return ResponseEntity.ok(ApiResponse.of(read(hotelId), "Arrival facts saved"));
    }

    static ArrivalFacts clean(ArrivalFacts b) {
        if (b == null) return new ArrivalFacts(null, null);
        String h = blank(b.checkInFrom());
        String p = blank(b.phone());
        if (h != null && !HOUR.matcher(h).matches()) throw new AmenityValidationException("INVALID_ARRIVAL_FACTS", "checkInFrom HH:mm");
        if (p != null && !PHONE.matcher(p).matches()) throw new AmenityValidationException("INVALID_ARRIVAL_FACTS", "phone");
        String u = blank(b.checkInUntil());
        String o = blank(b.checkOutUntil());
        if (u != null && !HOUR.matcher(u).matches()) throw new AmenityValidationException("INVALID_ARRIVAL_FACTS", "checkInUntil HH:mm");
        if (o != null && !HOUR.matcher(o).matches()) throw new AmenityValidationException("INVALID_ARRIVAL_FACTS", "checkOutUntil HH:mm");
        String d = blank(b.extrasDeposit());
        if (d != null && !d.equals("YES") && !d.equals("NO")) throw new AmenityValidationException("INVALID_ARRIVAL_FACTS", "extrasDeposit YES|NO");
        String dt = "YES".equals(d) ? blank(b.extrasDepositText()) : null;
        if (dt != null && dt.length() > DEPOSIT_TEXT_MAX) throw new AmenityValidationException("INVALID_ARRIVAL_FACTS", "extrasDepositText max 120");
        return new ArrivalFacts(h, p, u, o, d, dt);
    }

    private static String blank(String v) {
        return v == null || v.isBlank() ? null : v.strip();
    }

    private ArrivalFacts read(UUID hotelId) {
        List<?> rows = em.createNativeQuery("SELECT check_in_from, guest_phone, check_in_until, check_out_until, extras_deposit, "
                        + "extras_deposit_text FROM hotels WHERE id = :id")
                .setParameter("id", hotelId).getResultList();
        if (rows.isEmpty()) throw new ResourceNotFoundException("Hotel", "id", hotelId);
        Object[] r = (Object[]) rows.get(0);
        return new ArrivalFacts((String) r[0], (String) r[1], (String) r[2], (String) r[3], (String) r[4], (String) r[5]);
    }
}
