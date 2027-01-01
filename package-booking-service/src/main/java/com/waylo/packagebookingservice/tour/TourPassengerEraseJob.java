package com.waylo.packagebookingservice.tour;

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
 * phones are erased, and the buyer's phone and e-mail on the hold. A paid hold of a cancelled departure is still being refunded and waits. Logs only the count.
 */
@Component
public class TourPassengerEraseJob {

    static final int DAYS_AFTER_TOUR = 30;
    private static final Logger log = LoggerFactory.getLogger(TourPassengerEraseJob.class);

    private final TourHoldRepository holds;
    private final Clock clock;

    public TourPassengerEraseJob(TourHoldRepository holds, Clock clock) {
        this.holds = holds;
        this.clock = clock;
    }

    @Scheduled(cron = "0 45 3 * * *", zone = "Europe/Istanbul")
    @Transactional
    public void run() {
        LocalDate cut = LocalDate.now(clock.withZone(TourService.ISTANBUL)).minusDays(DAYS_AFTER_TOUR);
        List<UUID> ids = holds.findToErase(cut);
        int n = 0;
        for (UUID id : ids) {
            TourHold h = holds.findById(id).orElse(null);
            if (h == null) continue;
            n += holds.setPassengers(id, erased(h.passengersJson));
        }
        if (n > 0) log.info("Tour participant lists erased: {}", n);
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
