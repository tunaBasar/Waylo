package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.service.PassengerIdentity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 8.3: the tour hold, in the same database as the order. The places are taken by the
 * conditional update {@link TourDepartureRepository#TAKE} (capacity guard) and given back exactly once by the
 * HELD/CONFIRMED -> RELEASED update. Price, dates and the party come from here, never from the client.
 */
@Service
public class TourHoldService {

    /** Same window as the other verticals' holds before checkout extends them (OrderServiceImpl.PAYMENT_WINDOW). */
    static final Duration HOLD_TTL = Duration.ofMinutes(15);
    /** A HELD hold is swept this long after its expiry (the pending order expiry job normally releases it first). */
    static final Duration SWEEP_GRACE = Duration.ofMinutes(5);

    private static final Logger log = LoggerFactory.getLogger(TourHoldService.class);

    private final TourRepository tours;
    private final TourDepartureRepository departures;
    private final TourHoldRepository holds;
    private final AgencyDocumentRepository documents;
    private final Clock clock;
    /** Sales close this long before the start, the same setting as the bus (waylo.bus.sales-close-minutes). */
    private final Duration salesClose;
    /** The sweep runs outside a proxy call, so it opens its own transaction per hold. */
    private final org.springframework.transaction.support.TransactionTemplate tx;

    public TourHoldService(TourRepository tours, TourDepartureRepository departures, TourHoldRepository holds,
                           AgencyDocumentRepository documents, Clock clock,
                           org.springframework.transaction.PlatformTransactionManager txManager,
                           @org.springframework.beans.factory.annotation.Value("${waylo.bus.sales-close-minutes:30}") long salesCloseMinutes) {
        this.salesClose = Duration.ofMinutes(salesCloseMinutes);
        this.tx = new org.springframework.transaction.support.TransactionTemplate(txManager);
        this.tours = tours;
        this.departures = departures;
        this.holds = holds;
        this.documents = documents;
        this.clock = clock;
    }

    public record HoldRequest(UUID departureId, List<TourRules.Traveller> travellers, int singleRooms, UUID customerId,
                              UUID orderId, String idempotencyKey, String contactPhone, String contactEmail) { }

    /** What the order item is written from. freeCancelDays null = no free cancellation. */
    public record Held(UUID holdId, UUID organizationId, UUID tourId, UUID departureId, BigDecimal total, String currency,
                       LocalDateTime startAt, LocalDateTime endAt, Instant expiresAt, String description,
                       Integer freeCancelDays, int adults, int children, String mailPassengersJson, String agencyName,
                       String tursabNumber, String meetingPoint, String saleJson) { }

    /*
     * Every method joins the caller's transaction (order create, checkout extend, markPaid). A TourException is a business
     * answer the caller handles (a package refunds just the tour), so it must not mark that transaction rollback-only:
     * noRollbackFor. Nothing is written before the checks that throw. TourHoldTransactionIntegrationTest proves it.
     */
    /** ORG-SUSPEND: a suspended agency takes no new booking (setter, the one constructor stays). */
    private com.waylo.packagebookingservice.client.ActiveOrganizations activeOrganizations;

    @org.springframework.beans.factory.annotation.Autowired(required = false) // slice tests without the client
    public void setActiveOrganizations(com.waylo.packagebookingservice.client.ActiveOrganizations a) { this.activeOrganizations = a; }

    @Transactional(noRollbackFor = TourException.class)
    public Held hold(HoldRequest r) {
        TourHold existing = holds.findByIdempotencyKey(r.idempotencyKey()).orElse(null);
        if (existing != null) return held(existing);
        TourDeparture d = departures.findById(r.departureId())
                .orElseThrow(() -> new TourException(404, "DEPARTURE_NOT_FOUND", "Departure not found"));
        Tour t = tours.findById(d.tourId).orElseThrow(TourException::notFound);
        Instant now = Instant.now(clock);
        if (activeOrganizations != null && !activeOrganizations.isActive(t.organizationId)) {
            throw new TourException(409, "DEPARTURE_NOT_ON_SALE", "This departure is not on sale");
        }
        if (t.status != Tour.Status.PUBLISHED || !TourService.onSale(d, now, TourService.salesClose(t))
                || TourService.validTursab(documents, t.organizationId, LocalDate.now(clock.withZone(TourService.ISTANBUL))) == null
                || !TourRules.insuranceAllowsSale(TourService.validInsurance(documents, t.organizationId,
                        LocalDate.now(clock.withZone(TourService.ISTANBUL))) != null, LocalDate.now(clock.withZone(TourService.ISTANBUL)))) {
            throw new TourException(409, "DEPARTURE_NOT_ON_SALE", "This departure is not on sale");
        }
        LocalDate today = LocalDate.now(clock.withZone(TourService.ISTANBUL));
        TourRules.Price price = new TourRules.Price(d.priceAdult != null ? d.priceAdult : t.priceAdult,
                d.priceChild != null ? d.priceChild : t.priceChild, t.childMaxAge == null ? null : t.childMaxAge.intValue(),
                t.singleSupplement);
        TourRules.Party party = TourRules.check(r.travellers(), d.startDate, today, t.minAge, t.maxAge, price, r.singleRooms());
        int places = party.travellers().size();
        if (departures.take(d.id, places) != 1) {
            throw new TourException(409, "TOUR_SOLD_OUT", "Not enough free places on this departure");
        }
        TourHold h = new TourHold();
        h.id = UUID.randomUUID();
        h.departureId = d.id;
        h.tourId = t.id;
        h.organizationId = t.organizationId;
        h.orderId = r.orderId();
        h.customerId = r.customerId();
        h.idempotencyKey = r.idempotencyKey();
        h.places = places;
        h.adults = party.adults();
        h.children = party.children();
        h.singleRooms = party.singleRooms();
        h.totalAmount = party.total();
        h.currency = t.currency;
        h.passengersJson = passengersJson(party.travellers());
        h.contactPhone = trim(r.contactPhone(), 30);
        h.contactEmail = trim(r.contactEmail(), 200);
        h.status = TourHold.Status.HELD;
        h.expiresAt = now.plus(HOLD_TTL);
        h.createdAt = now;
        h.updatedAt = now;
        holds.saveAndFlush(h);
        return held(h);
    }

    /** 409 TOUR_HOLD_GONE when the hold is no longer HELD or already expired (the cart says "add it again"). */
    @Transactional(noRollbackFor = TourException.class)
    public void extend(UUID holdId, Instant until) {
        if (holds.extend(holdId, until) != 1) {
            throw new TourException(409, "TOUR_HOLD_GONE", "The tour hold expired or was released");
        }
    }

    /**
     * Gives the places back once, HELD or CONFIRMED. Only for callers that already settled the item (order expired or
     * cancelled, item refunded). Repeats, unknown ids and released holds change nothing.
     */
    @Transactional(noRollbackFor = TourException.class)
    public boolean release(UUID holdId) {
        TourHold h = holds.findById(holdId).orElse(null);
        if (h == null) return false;
        if (holds.release(holdId) != 1) return false;
        departures.giveBack(h.departureId, h.places);
        return true;
    }

    /** HELD -> RELEASED only (unpaid). False when a payment confirmed it first: then it is a paid hold. */
    @Transactional(noRollbackFor = TourException.class)
    public boolean releaseHeld(UUID holdId) {
        TourHold h = holds.findById(holdId).orElse(null);
        if (h == null || holds.releaseHeld(holdId) != 1) return false;
        departures.giveBack(h.departureId, h.places);
        return true;
    }

    /**
     * After payment. A RELEASED hold (swept, departure cancelled) is 422 TOUR_HOLD_GONE, a business answer for
     * payment-service (its OrderFeignConfig voids the payment on 422; a 409 would be retried as an outage); in a package the
     * order refunds just this item. When the confirmed places reach the minimum an OPEN departure becomes GUARANTEED, in
     * one conditional UPDATE.
     */
    @Transactional(noRollbackFor = TourException.class)
    public void confirm(UUID holdId) {
        TourHold h = holds.findById(holdId)
                .orElseThrow(() -> new TourException(422, "TOUR_HOLD_GONE", "The tour hold does not exist"));
        if (h.status == TourHold.Status.CONFIRMED) return;
        if (holds.confirm(holdId) != 1) {
            throw new TourException(422, "TOUR_HOLD_GONE", "The tour hold was released or its departure cancelled before payment");
        }
        departures.guarantee(h.departureId);
    }

    @Scheduled(fixedDelayString = "${waylo.tour.hold-sweep-interval-ms:60000}", initialDelay = 45000)
    public void sweep() {
        try {
            Instant cutoff = Instant.now(clock).minus(SWEEP_GRACE);
            for (UUID id : holds.findExpiredHeld(cutoff)) {
                try {
                    if (Boolean.TRUE.equals(tx.execute(st -> releaseExpired(id, cutoff)))) log.info("Tour hold {} expired, places given back", id);
                } catch (RuntimeException e) {
                    log.warn("Tour hold {} sweep failed, will retry: {}", id, e.getMessage());
                }
            }
        } catch (RuntimeException e) {
            log.warn("Tour hold sweep failed, will retry: {}", e.getMessage());
        }
    }

    /** The sweep's release: still HELD and still expired at the moment of the update. */
    @Transactional(noRollbackFor = TourException.class)
    public boolean releaseExpired(UUID holdId, Instant cutoff) {
        TourHold h = holds.findById(holdId).orElse(null);
        if (h == null || holds.releaseExpired(holdId, cutoff) != 1) return false;
        departures.giveBack(h.departureId, h.places);
        return true;
    }

    Held held(TourHold h) {
        TourDeparture d = departures.findById(h.departureId).orElseThrow();
        Tour t = tours.findById(h.tourId).orElseThrow();
        LocalDateTime start = d.startDate.atTime(d.startTime);
        LocalDateTime end = d.startDate.plusDays(Math.max(t.days - 1, 0)).atTime(23, 59);
        return new Held(h.id, h.organizationId, h.tourId, h.departureId, h.totalAmount, h.currency, start, end,
                h.expiresAt, description(t, d, h), t.freeCancelDays == null ? null : t.freeCancelDays.intValue(),
                h.adults, h.children, mailPassengersJson(passengers(h.passengersJson)), t.agencyName,
                TourService.validTursab(documents, t.organizationId, LocalDate.now(clock.withZone(TourService.ISTANBUL))),
                t.meetingPoint, TourSaleFacts.json(t, d, h, passengers(h.passengersJson), TourService.validInsurance(documents,
                        t.organizationId, LocalDate.now(clock.withZone(TourService.ISTANBUL)))));
    }

    static String description(Tour t, TourDeparture d, TourHold h) {
        String when = String.format("%02d.%02d.%d %02d:%02d", d.startDate.getDayOfMonth(), d.startDate.getMonthValue(),
                d.startDate.getYear(), d.startTime.getHour(), d.startTime.getMinute());
        String party = h.adults + " yetişkin" + (h.children > 0 ? ", " + h.children + " çocuk" : "");
        String text = t.title + ", " + when + ", " + party;
        return text.length() > 500 ? text.substring(0, 500) : text;
    }

    static String passengersJson(List<TourRules.Checked> list) {
        ArrayNode out = TourService.JSON.createArrayNode();
        for (TourRules.Checked c : list) {
            ObjectNode o = out.addObject();
            o.put("name", c.name());
            o.put("identityType", c.identity().type());
            o.put("identityNumber", c.identity().number());
            o.put("identityMasked", PassengerIdentity.mask(c.identity().type(), c.identity().number()));
            if (c.identity().nationality() != null) o.put("nationality", c.identity().nationality());
            o.put("birthDate", c.birthDate().toString());
            o.put("age", c.age());
            o.put("child", c.child());
            if (c.singleRoom()) o.put("singleRoom", true);
            if (c.phone() != null) o.put("phone", c.phone());
            if (c.guardianName() != null) {
                o.put("guardianName", c.guardianName());
                o.put("guardianPhone", c.guardianPhone());
            }
        }
        return TourService.JSON.writeValueAsString(out);
    }

    static List<Map<String, Object>> passengers(String json) {
        if (json == null || json.isBlank()) return List.of();
        return TourService.JSON.readValue(json, new TypeReference<List<Map<String, Object>>>() { });
    }

    /**
     * [{name, type: ADULT|CHILD, birthDate}] on the order item: the buyer's order page shows the birth date; the mails read
     * the name only (OrderServiceImpl.mailPassengers). Never the identity number or a phone.
     */
    static String mailPassengersJson(List<Map<String, Object>> list) {
        ArrayNode out = TourService.JSON.createArrayNode();
        for (Map<String, Object> p : list) {
            ObjectNode o = out.addObject().put("name", String.valueOf(p.get("name")))
                    .put("type", Boolean.TRUE.equals(p.get("child")) ? "CHILD" : "ADULT");
            if (p.get("birthDate") != null) o.put("birthDate", String.valueOf(p.get("birthDate")));
        }
        return TourService.JSON.writeValueAsString(out);
    }

    private static String trim(String s, int max) {
        if (s == null || s.isBlank()) return null;
        String v = s.trim();
        return v.length() > max ? v.substring(0, max) : v;
    }

    /** DECISIONS-3112 8.2/8.4: the current departure facts of these TOUR holds, one query; empty input, no query. */
    public Map<UUID, com.waylo.packagebookingservice.dto.TourDepartureFacts> departureFacts(java.util.Collection<UUID> holdIds) {
        if (holdIds == null || holdIds.isEmpty()) return Map.of();
        Map<UUID, com.waylo.packagebookingservice.dto.TourDepartureFacts> out = new java.util.HashMap<>();
        for (Object[] r : holds.departureFactsOfHolds(holdIds)) {
            UUID id = r[0] instanceof UUID u ? u : UUID.fromString(String.valueOf(r[0]));
            Integer min = r[1] == null ? null : ((Number) r[1]).intValue();
            java.time.LocalDate start = r[3] instanceof java.sql.Date d ? d.toLocalDate() : (java.time.LocalDate) r[3];
            out.put(id, com.waylo.packagebookingservice.dto.TourDepartureFacts.of(min, ((Number) r[4]).intValue(), String.valueOf(r[2]), start));
        }
        return out;
    }
}
