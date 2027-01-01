package com.waylo.hotelservice.report;

import com.waylo.hotelservice.report.ReportDtos.Money;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Date;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * D137 (s6 chain view, y8 empty days): the coming days per hotel, from stored rows only. Sellable night of a hotel = some
 * active room type has rooms left after out of service, is not closed (stop sell) and has a price of an active price
 * option that night. Nights without that are grouped into ranges with their reason; nights the owner closed himself
 * (stop sell) are not reported. Callers authorize the hotel ids first (same rule as the monthly report).
 */
@Service
public class OutlookService {

    public enum Reason { NO_PRICE, NO_ROOMS }

    public record ClosedRange(LocalDate from, LocalDate to, int nights, Reason reason) {}

    public record HotelOutlook(UUID hotelId, String name, int availableNights, int wayloNights, int ownNights,
                               BigDecimal occupancyPercent, List<Money> revenue, List<ClosedRange> closed) {}

    public record Outlook(LocalDate from, LocalDate to, int days, List<HotelOutlook> hotels) {}

    /** What one night of one hotel is: sellable, closed by the owner, or not for sale with a reason. */
    enum Night { SELLABLE, OWNER_CLOSED, NO_PRICE, NO_ROOMS }

    private final EntityManager em;

    public OutlookService(EntityManager em) {
        this.em = em;
    }

    @Transactional(readOnly = true)
    public Outlook outlook(Map<UUID, String> hotels, LocalDate from, int days) {
        LocalDate to = from.plusDays(days - 1L);
        String[] ids = hotels.keySet().stream().map(UUID::toString).toArray(String[]::new);

        @SuppressWarnings("unchecked")
        List<Object[]> nights = em.createNativeQuery(
                "SELECT i.hotel_id, i.stay_date, "
                        + "bool_or(i.stop_sell) AS closed, "
                        + "bool_or(NOT i.stop_sell AND i.allotment - i.out_of_service > 0) AS rooms, "
                        + "bool_or(NOT i.stop_sell AND i.allotment - i.out_of_service > 0 AND EXISTS ("
                        + "  SELECT 1 FROM daily_rates r JOIN rate_plans p ON p.id = r.rate_plan_id AND p.status = 'ACTIVE' "
                        + "  WHERE r.room_type_id = i.room_type_id AND r.stay_date = i.stay_date)) AS sellable, "
                        + "COALESCE(SUM(CASE WHEN i.stop_sell THEN 0 ELSE i.allotment - i.out_of_service END), 0), "
                        + "COALESCE(SUM(i.confirmed), 0), COALESCE(SUM(i.own_sold), 0) "
                        + "FROM daily_inventory i JOIN room_types t ON t.id = i.room_type_id AND t.status = 'ACTIVE' "
                        + "WHERE i.hotel_id = ANY (CAST(?1 AS uuid[])) AND i.stay_date BETWEEN ?2 AND ?3 "
                        + "GROUP BY i.hotel_id, i.stay_date")
                .setParameter(1, ids).setParameter(2, from).setParameter(3, to).getResultList();

        @SuppressWarnings("unchecked")
        List<Object[]> rev = em.createNativeQuery(
                "SELECT h.hotel_id, n.currency, COALESCE(SUM(n.amount), 0) FROM hotel_holds h "
                        + "JOIN hotel_quote_nights n ON n.quote_id = h.quote_id "
                        + "WHERE h.status = 'CONFIRMED' AND h.hotel_id = ANY (CAST(?1 AS uuid[])) AND n.stay_date BETWEEN ?2 AND ?3 "
                        + "GROUP BY h.hotel_id, n.currency ORDER BY n.currency")
                .setParameter(1, ids).setParameter(2, from).setParameter(3, to).getResultList();

        Map<UUID, Map<LocalDate, Night>> byHotel = new HashMap<>();
        Map<UUID, int[]> sums = new HashMap<>();
        for (Object[] r : nights) {
            UUID hotel = UUID.fromString(r[0].toString());
            LocalDate day = r[1] instanceof Date d ? d.toLocalDate() : LocalDate.parse(r[1].toString());
            boolean closed = Boolean.TRUE.equals(r[2]);
            boolean rooms = Boolean.TRUE.equals(r[3]);
            boolean sellable = Boolean.TRUE.equals(r[4]);
            Night n = sellable ? Night.SELLABLE : rooms ? Night.NO_PRICE : closed ? Night.OWNER_CLOSED : Night.NO_ROOMS;
            byHotel.computeIfAbsent(hotel, k -> new HashMap<>()).put(day, n);
            int[] s = sums.computeIfAbsent(hotel, k -> new int[3]);
            s[0] += ((Number) r[5]).intValue();
            s[1] += ((Number) r[6]).intValue();
            s[2] += ((Number) r[7]).intValue();
        }
        Map<UUID, List<Money>> money = new HashMap<>();
        for (Object[] r : rev) {
            money.computeIfAbsent(UUID.fromString(r[0].toString()), k -> new ArrayList<>())
                    .add(new Money(r[1].toString().trim(), new BigDecimal(r[2].toString()).setScale(2, RoundingMode.HALF_UP)));
        }

        List<HotelOutlook> out = new ArrayList<>();
        for (Map.Entry<UUID, String> h : hotels.entrySet()) {
            int[] s = sums.getOrDefault(h.getKey(), new int[3]);
            int sold = s[1] + s[2];
            BigDecimal occ = s[0] <= 0 ? BigDecimal.ZERO
                    : BigDecimal.valueOf(sold * 100L).divide(BigDecimal.valueOf(s[0]), 1, RoundingMode.HALF_UP);
            out.add(new HotelOutlook(h.getKey(), h.getValue(), s[0], s[1], s[2], occ,
                    money.getOrDefault(h.getKey(), List.of()), ranges(byHotel.getOrDefault(h.getKey(), Map.of()), from, to)));
        }
        return new Outlook(from, to, days, out);
    }

    /** Consecutive not-for-sale nights with the same reason; a night without any row counts as NO_ROOMS. */
    static List<ClosedRange> ranges(Map<LocalDate, Night> nights, LocalDate from, LocalDate to) {
        List<ClosedRange> out = new ArrayList<>();
        LocalDate start = null;
        Reason current = null;
        for (LocalDate d = from; !d.isAfter(to.plusDays(1)); d = d.plusDays(1)) {
            Night n = d.isAfter(to) ? Night.SELLABLE : nights.getOrDefault(d, Night.NO_ROOMS);
            Reason r = n == Night.NO_PRICE ? Reason.NO_PRICE : n == Night.NO_ROOMS ? Reason.NO_ROOMS : null;
            if (current != null && r != current) {
                LocalDate end = d.minusDays(1);
                out.add(new ClosedRange(start, end, (int) (end.toEpochDay() - start.toEpochDay()) + 1, current));
                current = null;
            }
            if (r != null && current == null) {
                start = d;
                current = r;
            }
        }
        return out;
    }

    /** Stable hotel order for the chain view (name). */
    static Map<UUID, String> ordered(Map<UUID, String> hotels) {
        Map<UUID, String> out = new LinkedHashMap<>();
        hotels.entrySet().stream().sorted(Map.Entry.comparingByValue()).forEach(e -> out.put(e.getKey(), e.getValue()));
        return out;
    }
}
