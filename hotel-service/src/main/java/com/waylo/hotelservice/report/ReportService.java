package com.waylo.hotelservice.report;

import com.waylo.hotelservice.report.ReportDtos.LeadTimeBucket;
import com.waylo.hotelservice.report.ReportDtos.MonthReport;
import com.waylo.hotelservice.report.ReportDtos.Money;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * "Raporlar" (D123 4.3). Every number comes from stored rows of this service:
 * daily_inventory (allotment, out of service, own sold), confirmed hotel_holds with their frozen quote nights
 * (what the guest paid per stay date), released holds that had been confirmed (cancellations).
 * Callers authorize the hotel ids first.
 */
@Service
public class ReportService {

    /** Lead time buckets: days between the confirmation and the arrival. */
    static final int[][] BUCKETS = {{0, 1}, {2, 7}, {8, 30}, {31, 90}, {91, -1}};

    private final EntityManager em;

    public ReportService(EntityManager em) {
        this.em = em;
    }

    @Transactional(readOnly = true)
    public MonthReport month(List<UUID> hotelIds, YearMonth month) {
        LocalDate from = month.atDay(1);
        LocalDate to = month.atEndOfMonth();
        String[] ids = hotelIds.stream().map(UUID::toString).toArray(String[]::new);

        Object[] inv = (Object[]) bind(em.createNativeQuery(
                "SELECT COALESCE(SUM(allotment - out_of_service), 0), COALESCE(SUM(own_sold), 0) FROM daily_inventory "
                        + "WHERE hotel_id = ANY (CAST(?1 AS uuid[])) AND stay_date BETWEEN ?2 AND ?3"), ids, from, to)
                .getSingleResult();
        int available = ((Number) inv[0]).intValue();
        int own = ((Number) inv[1]).intValue();

        @SuppressWarnings("unchecked")
        List<Object[]> rev = bind(em.createNativeQuery(
                "SELECT n.currency, COALESCE(SUM(n.amount), 0), COALESCE(SUM(h.rooms), 0) FROM hotel_holds h "
                        + "JOIN hotel_quote_nights n ON n.quote_id = h.quote_id "
                        + "WHERE h.status = 'CONFIRMED' AND h.hotel_id = ANY (CAST(?1 AS uuid[])) AND n.stay_date BETWEEN ?2 AND ?3 "
                        + "GROUP BY n.currency ORDER BY n.currency"), ids, from, to).getResultList();
        int wayloNights = 0;
        List<Money> revenue = new ArrayList<>();
        List<BigDecimal> amounts = new ArrayList<>();
        List<Integer> nightsPerCurrency = new ArrayList<>();
        for (Object[] r : rev) {
            BigDecimal amount = new BigDecimal(r[1].toString()).setScale(2, RoundingMode.HALF_UP);
            revenue.add(new Money(r[0].toString().trim(), amount));
            amounts.add(amount);
            nightsPerCurrency.add(((Number) r[2]).intValue());
            wayloNights += ((Number) r[2]).intValue();
        }
        List<Money> perSold = new ArrayList<>();
        List<Money> perAvailable = new ArrayList<>();
        for (int i = 0; i < revenue.size(); i++) {
            String cur = revenue.get(i).currency();
            perSold.add(new Money(cur, divide(amounts.get(i), nightsPerCurrency.get(i))));
            perAvailable.add(new Money(cur, divide(amounts.get(i), available)));
        }

        Number bookings = (Number) bind(em.createNativeQuery(
                "SELECT COUNT(*) FROM hotel_holds h WHERE h.status = 'CONFIRMED' AND h.hotel_id = ANY (CAST(?1 AS uuid[])) "
                        + "AND h.check_in BETWEEN ?2 AND ?3"), ids, from, to).getSingleResult();
        Number cancellations = (Number) bind(em.createNativeQuery(
                "SELECT COUNT(*) FROM hotel_holds h WHERE h.status = 'RELEASED' AND h.confirmed_at IS NOT NULL "
                        + "AND h.hotel_id = ANY (CAST(?1 AS uuid[])) AND h.check_in BETWEEN ?2 AND ?3"), ids, from, to).getSingleResult();

        @SuppressWarnings("unchecked")
        List<Object> leads = bind(em.createNativeQuery(
                "SELECT GREATEST(0, h.check_in - CAST(h.confirmed_at AS date)) FROM hotel_holds h "
                        + "WHERE h.status = 'CONFIRMED' AND h.confirmed_at IS NOT NULL AND h.hotel_id = ANY (CAST(?1 AS uuid[])) "
                        + "AND h.check_in BETWEEN ?2 AND ?3"), ids, from, to).getResultList();
        int[] counts = new int[BUCKETS.length];
        for (Object o : leads) {
            int days = ((Number) o).intValue();
            for (int b = 0; b < BUCKETS.length; b++) {
                if (days >= BUCKETS[b][0] && (BUCKETS[b][1] < 0 || days <= BUCKETS[b][1])) {
                    counts[b]++;
                    break;
                }
            }
        }
        List<LeadTimeBucket> lead = new ArrayList<>();
        for (int b = 0; b < BUCKETS.length; b++) {
            Integer upper = BUCKETS[b][1] < 0 ? null : BUCKETS[b][1];
            lead.add(new LeadTimeBucket(BUCKETS[b][0] + (upper == null ? "+" : "-" + upper), BUCKETS[b][0], upper, counts[b]));
        }

        int sold = wayloNights + own;
        BigDecimal occupancy = available <= 0 ? BigDecimal.ZERO
                : BigDecimal.valueOf(sold * 100L).divide(BigDecimal.valueOf(available), 1, RoundingMode.HALF_UP);
        return new MonthReport(month.toString(), hotelIds, available, wayloNights, own, sold, occupancy,
                revenue, perSold, perAvailable, bookings.intValue(), cancellations.intValue(), lead);
    }

    private static BigDecimal divide(BigDecimal amount, int by) {
        return by <= 0 ? BigDecimal.ZERO.setScale(2) : amount.divide(BigDecimal.valueOf(by), 2, RoundingMode.HALF_UP);
    }

    private static Query bind(Query q, String[] ids, LocalDate from, LocalDate to) {
        return q.setParameter(1, ids).setParameter(2, from).setParameter(3, to);
    }
}
