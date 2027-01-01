package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.client.CrmClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * KVKK (hog 01.01.2027, z3/s4 phones): 30 days after a tour's last day the agency's participant list keeps only name,
 * age and child flag (the age group) and the room; identity number and type, nationality, birth date, guardian and
 * phones are erased, and the buyer's phone and e-mail on the hold. A paid hold of a cancelled departure is still being refunded and waits.
 * An order with an open support case (disputes are support cases) waits; one that ever had a case keeps the list 90 days.
 * crm-service not answering: nothing is erased in that run (the next night tries again). Logs only the count.
 */
@Component
public class TourPassengerEraseJob {

    static final int DAYS_AFTER_TOUR = 30;
    static final int DAYS_AFTER_TOUR_WITH_CASE = 90;
    private static final Logger log = LoggerFactory.getLogger(TourPassengerEraseJob.class);

    private final TourHoldRepository holds;
    private final Clock clock;
    private final CrmClient crm;

    public TourPassengerEraseJob(TourHoldRepository holds, Clock clock, CrmClient crm) {
        this.holds = holds;
        this.clock = clock;
        this.crm = crm;
    }

    @Scheduled(cron = "0 45 3 * * *", zone = "Europe/Istanbul")
    @Transactional
    public void run() {
        LocalDate today = LocalDate.now(clock.withZone(TourService.ISTANBUL));
        List<Object[]> rows = holds.findToErase(today.minusDays(DAYS_AFTER_TOUR));
        if (rows.isEmpty()) return;
        Map<UUID, Boolean> cases;
        try {
            String orders = rows.stream().map(r -> String.valueOf(r[1])).filter(x -> !"null".equals(x)).distinct()
                    .collect(java.util.stream.Collectors.joining(","));
            cases = new java.util.HashMap<>();
            if (!orders.isEmpty()) for (CrmClient.OrderCases c : crm.supportCasesByOrders(orders)) cases.put(c.orderId(), c.open());
        } catch (RuntimeException e) {
            log.warn("Tour participant erase skipped: crm-service did not answer");
            return;
        }
        int n = 0;
        for (UUID id : erasable(rows, cases, today)) {
            TourHold h = holds.findById(id).orElse(null);
            if (h == null) continue;
            n += holds.setPassengers(id, erased(h.passengersJson));
        }
        if (n > 0) log.info("Tour participant lists erased: {}", n);
    }

    /** Rows {holdId, orderId, lastDay}: no case erases after 30 days, a closed case after 90, an open case never now. */
    static List<UUID> erasable(List<Object[]> rows, Map<UUID, Boolean> cases, LocalDate today) {
        List<UUID> out = new java.util.ArrayList<>();
        for (Object[] r : rows) {
            UUID order = r[1] == null ? null : UUID.fromString(String.valueOf(r[1]));
            Boolean open = order == null ? null : cases.get(order);
            if (Boolean.TRUE.equals(open)) continue;
            LocalDate last = r[2] instanceof java.sql.Date d ? d.toLocalDate() : (LocalDate) r[2];
            if (open != null && !last.isBefore(today.minusDays(DAYS_AFTER_TOUR_WITH_CASE))) continue;
            out.add(UUID.fromString(String.valueOf(r[0])));
        }
        return out;
    }

    /** The list with only what the agency may keep; every entry says erased. */
    static String erased(String json) {
        ArrayNode out = TourService.JSON.createArrayNode();
        for (Map<String, Object> p : TourHoldService.passengers(json)) {
            ObjectNode o = out.addObject();
            o.put("name", String.valueOf(p.get("name")));
            if (p.get("age") instanceof Number a) o.put("age", a.intValue());
            o.put("child", Boolean.TRUE.equals(p.get("child")));
            if (Boolean.TRUE.equals(p.get("singleRoom"))) o.put("singleRoom", true);
            o.put("identityMasked", "Silindi");
            o.put("erased", true);
        }
        return TourService.JSON.writeValueAsString(out);
    }
}
