package com.waylo.packagebookingservice.tour;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.client.AuthOrganizationClient;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.AuthorizationUnavailableException;
import com.waylo.packagebookingservice.tour.TourDtos.Departure;
import com.waylo.packagebookingservice.tour.TourDtos.DepartureRequest;
import com.waylo.packagebookingservice.tour.TourDtos.Managed;
import com.waylo.packagebookingservice.tour.TourDtos.ManagedPage;
import com.waylo.packagebookingservice.tour.TourDtos.PlanDay;
import com.waylo.packagebookingservice.tour.TourDtos.PublicCard;
import com.waylo.packagebookingservice.tour.TourDtos.PublicPage;
import com.waylo.packagebookingservice.tour.TourDtos.PublicTour;
import com.waylo.packagebookingservice.tour.TourDtos.Request;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * DECISIONS-3112-CONTRACT 8.2: tours of travel agencies. Draft, review, publish like curated packages
 * (CURATED-PACKAGES-CONTRACT.md 3): the partner edits a DRAFT or REJECTED tour and sends it, an admin publishes it or
 * returns it with a reason. The tables have no RLS: a tour of another organization is 404 here.
 */
@Service
public class TourService {

    static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");
    static final int PARTNER_LIMIT = 100;
    static final int MAX_DEPARTURES = 200;
    /** Paket Tur Sözleşmeleri Yönetmeliği m.16: a cancellation 30 or more days before the start is refunded in full. */
    static final int MAX_FREE_CANCEL_DAYS = 30;
    static final JsonMapper JSON = JsonMapper.builder().build();

    private static final Logger log = LoggerFactory.getLogger(TourService.class);

    private final TourRepository tours;
    private final TourDepartureRepository departures;
    private final TourPhotoRepository photos;
    private final TourHoldRepository holds;
    private final AgencyDocumentRepository documents;
    private final AuthAccessClient accessClient;
    private final AuthOrganizationClient organizationClient;
    private final Clock clock;
    private final java.time.Duration salesClose;
    private final com.waylo.packagebookingservice.event.OutboxWriter outbox;

    public TourService(TourRepository tours, TourDepartureRepository departures, TourPhotoRepository photos,
                       TourHoldRepository holds, AgencyDocumentRepository documents, AuthAccessClient accessClient,
                       AuthOrganizationClient organizationClient, Clock clock,
                       @org.springframework.beans.factory.annotation.Value("${waylo.bus.sales-close-minutes:30}") long salesCloseMinutes,
                       com.waylo.packagebookingservice.event.OutboxWriter outbox) {
        this.outbox = outbox;
        this.salesClose = java.time.Duration.ofMinutes(salesCloseMinutes);
        this.tours = tours;
        this.departures = departures;
        this.photos = photos;
        this.holds = holds;
        this.documents = documents;
        this.accessClient = accessClient;
        this.organizationClient = organizationClient;
        this.clock = clock;
    }

    // ---- public ----


    /** ORG-SUSPEND: a suspended agency sells nothing new (setter, the one constructor stays). */
    private com.waylo.packagebookingservice.client.ActiveOrganizations activeOrganizations;

    @org.springframework.beans.factory.annotation.Autowired(required = false) // slice tests without the client
    public void setActiveOrganizations(com.waylo.packagebookingservice.client.ActiveOrganizations a) { this.activeOrganizations = a; }

    boolean agencyActive(UUID orgId) { return activeOrganizations == null || activeOrganizations.isActive(orgId); }

    @Transactional(readOnly = true)
    public PublicPage publicList(String city, int page, int size) {
        return publicList(TourSearch.Query.of(city, null, null, null, null, null, null, null), page, size);
    }

    /**
     * D127: the public list with its filters. Every published tour of an agency with a valid TÜRSAB certificate is read
     * with its departures on sale now (same rule as the tour page), in a fixed number of queries; filters, order and paging
     * follow, so total and pages fit the cards.
     */
    @Transactional(readOnly = true)
    public PublicPage publicList(TourSearch.Query q, int page, int size) {
        int p = Math.max(page, 0);
        int s = Math.min(Math.max(size, 1), 50);
        List<TourSearch.Hit> hits = TourSearch.search(candidates(), q);
        List<TourSearch.Hit> slice = hits.stream().skip((long) p * s).limit(s).toList();
        List<UUID> ids = slice.stream().map(h -> h.tour().id).toList();
        Map<UUID, UUID> covers = ids.isEmpty() ? Map.of() : photos.findByTourIdInAndReviewStatusOrderByPositionAsc(ids, TourPhoto.Review.APPROVED)
                .stream().collect(Collectors.toMap(ph -> ph.tourId, ph -> ph.id, (a, b) -> a));
        List<UUID> shownIds = slice.stream().filter(h -> h.shown() != null).map(h -> h.shown().id).toList();
        Map<UUID, Long> sold = soldOf(shownIds);
        List<PublicCard> cards = new ArrayList<>();
        for (TourSearch.Hit h : slice) {
            Tour t = h.tour();
            TourDeparture d = h.shown();
            UUID cover = covers.get(t.id);
            cards.add(new PublicCard(t.id, t.title, t.summary, t.departureCity, list(t.placesJson), t.days, t.nights, h.priceFrom(),
                    t.currency, cover == null ? null : publicPhotoUrl(t.id, cover), d == null ? null : d.startDate, t.agencyName,
                    d != null && d.state == TourDeparture.State.GUARANTEED, d == null ? null : d.minPeople,
                    d == null ? null : sold.getOrDefault(d.id, 0L).intValue(), d == null ? null : TourSearch.price(t, d)));
        }
        return new PublicPage(cards, p, s, hits.size());
    }

    /** D127: places and departure cities that are really on sale, for the "Nereye" and "Nereden" suggestions. */
    @Transactional(readOnly = true)
    public List<TourDtos.PublicPlace> publicPlaces() {
        return TourSearch.places(candidates()).stream().map(x -> new TourDtos.PublicPlace(x.name(), x.tours())).toList();
    }

    /** Published tours of agencies with a valid TÜRSAB certificate, each with its departures on sale now. */
    private List<TourSearch.Candidate> candidates() {
        List<Tour> published = tours.findByStatus(Tour.Status.PUBLISHED);
        if (published.isEmpty()) return List.of();
        LocalDate today = today();
        List<UUID> orgs = published.stream().map(t -> t.organizationId).distinct().toList();
        Map<UUID, List<AgencyDocument>> docs = documents.findByOrganizationIdInOrderByCreatedAtDesc(orgs).stream()
                .collect(Collectors.groupingBy(d -> d.organizationId));
        Instant now = Instant.now(clock);
        Map<UUID, Tour> byId = published.stream().collect(Collectors.toMap(t -> t.id, t -> t));
        Map<UUID, List<TourDeparture>> sale = departures.findSellableIn(published.stream().map(t -> t.id).toList(), today).stream()
                .filter(d -> onSale(d, now, salesClose(byId.get(d.tourId)))).collect(Collectors.groupingBy(d -> d.tourId));
        List<TourSearch.Candidate> out = new ArrayList<>();
        java.util.Set<UUID> activeOrgs = activeOrganizations == null ? null : activeOrganizations.ids();
        for (Tour t : published) {
            if (activeOrgs != null && !activeOrgs.contains(t.organizationId)) continue; // ORG-SUSPEND
            if (validTursab(docs.getOrDefault(t.organizationId, List.of()), today) == null) continue; // rejected or ran out
            if (!TourRules.insuranceAllowsSale(validInsurance(docs.getOrDefault(t.organizationId, List.of()), today) != null, today)) continue;
            out.add(new TourSearch.Candidate(t, sale.getOrDefault(t.id, List.of())));
        }
        return out;
    }

    private Map<UUID, Long> soldOf(List<UUID> departureIds) {
        if (departureIds.isEmpty()) return Map.of();
        return holds.soldPlacesIn(departureIds).stream()
                .collect(Collectors.toMap(r -> (UUID) r[0], r -> ((Number) r[1]).longValue()));
    }

    @Transactional(readOnly = true)
    public PublicTour publicGet(UUID id) {
        Tour t = tours.findById(id).filter(x -> x.status == Tour.Status.PUBLISHED).orElseThrow(TourException::notFound);
        if (!agencyActive(t.organizationId)) throw TourException.notFound(); // ORG-SUSPEND
        List<AgencyDocument> agencyDocs = documents.findByOrganizationIdOrderByCreatedAtDesc(t.organizationId);
        String tursab = validTursab(agencyDocs, today());
        if (tursab == null) throw TourException.notFound();
        TourDtos.Insurance insurance = validInsurance(agencyDocs, today());
        if (!TourRules.insuranceAllowsSale(insurance != null, today())) throw TourException.notFound();
        List<TourPhoto> approved = photos.findByTourIdOrderByPositionAsc(id).stream()
                .filter(ph -> ph.reviewStatus == TourPhoto.Review.APPROVED).toList();
        List<String> urls = approved.stream().map(ph -> publicPhotoUrl(id, ph.id)).toList();
        List<String> credits = approved.stream().map(ph -> ph.credit).collect(java.util.stream.Collectors.toList());
        List<TourDeparture> open = onSale(t);
        // confirmed places per departure, so "şu an 12 kişi" is the real count (one query)
        Map<UUID, Long> sold = soldOf(open.stream().map(d -> d.id).toList());
        List<Departure> deps = open.stream().map(d -> departure(d, sold.getOrDefault(d.id, 0L).intValue(), t.freeCancelDays, 0, today())).toList();
        return new PublicTour(t.id, t.title, t.summary, t.description, t.departureCity, list(t.placesJson), t.days, t.nights,
                plan(t.planJson), list(t.includedJson), list(t.excludedJson), t.meetingPoint, t.languages, toInt(t.minAge),
                toInt(t.maxAge), t.accessibilityNote, toInt(t.freeCancelDays), t.priceAdult, t.priceChild,
                toInt(t.childMaxAge), t.singleSupplement, t.currency, urls, deps, t.agencyName, tursab, credits, insurance, facts(t));
    }

    /** Departures a customer can buy now: the same rule for the list, the detail page and the hold. */
    private List<TourDeparture> onSale(Tour t) {
        Instant now = Instant.now(clock);
        return departures.findSellable(t.id, today()).stream().filter(d -> onSale(d, now, salesClose(t))).toList();
    }

    /**
     * OPEN or GUARANTEED, sales not closed yet (start minus the close time, like the bus) and not waiting for the agency's
     * decision about the minimum (DECISIONS-3112 8.4: after the decision day until it runs the departure or cancels it).
     */
    static boolean onSale(TourDeparture d, Instant now, java.time.Duration salesClose) {
        return d.sellable() && startOf(d).minus(salesClose).isAfter(now)
                && !TourRules.waitsForMinDecision(d, now.atZone(ISTANBUL).toLocalDate());
    }

    /** The agency's TÜRSAB number when its certificate is APPROVED and not past valid_until, else null. */
    @Transactional(readOnly = true)
    public String tursabNumber(UUID orgId) {
        return validTursab(documents, orgId, today());
    }

    static String validTursab(AgencyDocumentRepository documents, UUID orgId, LocalDate today) {
        return validTursab(documents.findByOrganizationIdOrderByCreatedAtDesc(orgId), today);
    }

    /** The same rule over already loaded documents (newest first). */
    static String validTursab(List<AgencyDocument> newestFirst, LocalDate today) {
        return newestFirst.stream()
                .filter(d -> d.type == AgencyDocument.Type.TURSAB_CERTIFICATE && d.status == AgencyDocument.Status.APPROVED)
                .filter(d -> d.validUntil == null || !d.validUntil.isBefore(today))
                .map(d -> d.documentNumber).findFirst().orElse(null);
    }

    /**
     * TOUR-TRUST-CONTRACT 1: the newest APPROVED compulsory package tour insurance whose period contains today, else null.
     * Expiry like TÜRSAB: a policy past valid_until stops counting on its own.
     */
    static TourDtos.Insurance validInsurance(List<AgencyDocument> newestFirst, LocalDate today) {
        return newestFirst.stream()
                .filter(d -> d.type == AgencyDocument.Type.PACKAGE_TOUR_INSURANCE && d.status == AgencyDocument.Status.APPROVED)
                .filter(d -> d.validFrom != null && !d.validFrom.isAfter(today) && d.validUntil != null && !d.validUntil.isBefore(today))
                .map(d -> new TourDtos.Insurance(d.insurer, d.documentNumber, d.validFrom, d.validUntil)).findFirst().orElse(null);
    }

    static TourDtos.Insurance validInsurance(AgencyDocumentRepository documents, UUID orgId, LocalDate today) {
        return validInsurance(documents.findByOrganizationIdOrderByCreatedAtDesc(orgId), today);
    }

    // ---- partner ----

    @Transactional(readOnly = true)
    public List<Managed> partnerList(UUID userId, UUID orgId) {
        requireTourDesk(userId, orgId);
        // s4 01.01.2027 (D128): prices stay with the owner, an employee (TOUR_DESK only) gets the list without them
        boolean manager = allows(userId, orgId, "TOUR_MANAGE");
        // z3 01.01.2027: with the departures (no photos), the start page of the staff shows today's departure from them
        return tours.findByOrganizationIdAndStatusNotOrderByUpdatedAtDesc(orgId, Tour.Status.ARCHIVED).stream()
                .map(t -> managed(t, false, true)).map(m -> manager ? m : withoutPrices(m)).toList();
    }

    @Transactional
    public Managed partnerCreate(UUID userId, UUID orgId, Request r) {
        requireTourManage(userId, orgId);
        if (tours.findByOrganizationIdAndStatusNotOrderByUpdatedAtDesc(orgId, Tour.Status.ARCHIVED).size() >= PARTNER_LIMIT) {
            throw new TourException(409, "TOUR_LIMIT", "An agency may have at most " + PARTNER_LIMIT + " tours that are not archived");
        }
        Tour t = new Tour();
        t.id = UUID.randomUUID();
        t.organizationId = orgId;
        t.createdBy = userId;
        t.status = Tour.Status.DRAFT;
        apply(t, r);
        t.agencyName = organizationName(orgId);
        t.createdAt = now();
        t.updatedAt = t.createdAt;
        return managed(tours.save(t), true);
    }

    @Transactional(readOnly = true)
    public Managed partnerGet(UUID userId, UUID orgId, UUID id) {
        requireTourManage(userId, orgId);
        return managed(ownedBy(orgId, id), true);
    }

    @Transactional
    public Managed partnerUpdate(UUID userId, UUID orgId, UUID id, Request r) {
        requireTourManage(userId, orgId);
        Tour t = ownedBy(orgId, id);
        if (t.status != Tour.Status.DRAFT && t.status != Tour.Status.REJECTED) {
            throw new TourException(409, "TOUR_NOT_EDITABLE", "Only a draft or returned tour can be edited, withdraw it first");
        }
        String before = essentials(t);
        apply(t, r);
        if (!before.equals(essentials(t)) && hasSoldFuture(t.id)) {
            // Paket Tur Sözleşmeleri Yönetmeliği m.10: an essential change lets the traveller step back; not on Waylo for now
            throw new TourException(409, "TOUR_ESSENTIALS_LOCKED", "Satılmış gelecek kalkışı olan bir turda gün sayısı, kalkış "
                    + "şehri, gezilen yerler, program, buluşma noktası, otel ve fiyata dahil olanlar değiştirilemez: bu, satın alan müşteriler için sözleşmenin "
                    + "esaslı bir değişikliği olur. Fiyat, fotoğraf ve açıklamaları değiştirebilirsiniz.");
        }
        t.agencyName = organizationName(orgId);
        t.updatedAt = now();
        return managed(tours.save(t), true);
    }

    /** What the buyers bought (m.10): days, nights, departure city, places, programme, meeting point, what is included. */
    static String essentials(Tour t) {
        return t.days + "|" + t.nights + "|" + t.departureCity + "|" + t.placesJson + "|" + t.planJson + "|" + t.meetingPoint
                + "|" + t.includedJson + "|" + t.hotel;
    }

    private boolean hasSoldFuture(UUID tourId) {
        Instant now = now();
        return departures.findByTourIdOrderByStartDateAscStartTimeAsc(tourId).stream()
                .anyMatch(d -> d.state != TourDeparture.State.CANCELLED && startOf(d).isAfter(now) && holds.soldPlaces(d.id) > 0);
    }

    @Transactional
    public Managed submit(UUID userId, UUID orgId, UUID id) {
        requireTourManage(userId, orgId);
        Tour t = ownedBy(orgId, id);
        if (t.status != Tour.Status.DRAFT && t.status != Tour.Status.REJECTED) {
            throw TourException.state("Only a draft or returned tour can be sent for review");
        }
        if (photos.countByTourId(id) == 0) throw TourException.invalid("photos", "At least one cover photo is required");
        t.status = Tour.Status.PENDING_REVIEW;
        t.rejectionReason = null;
        t.submittedAt = now();
        t.updatedAt = t.submittedAt;
        return managed(tours.save(t), true);
    }

    /** PENDING_REVIEW or PUBLISHED -> DRAFT. Sold places stay valid; a draft is not on sale. */
    @Transactional
    public Managed withdraw(UUID userId, UUID orgId, UUID id) {
        requireTourManage(userId, orgId);
        Tour t = ownedBy(orgId, id);
        if (t.status != Tour.Status.PENDING_REVIEW && t.status != Tour.Status.PUBLISHED) {
            throw TourException.state("Only a tour in review or on sale can be withdrawn");
        }
        t.status = Tour.Status.DRAFT;
        t.updatedAt = now();
        return managed(tours.save(t), true);
    }

    @Transactional
    public void partnerArchive(UUID userId, UUID orgId, UUID id) {
        requireTourManage(userId, orgId);
        Tour t = ownedBy(orgId, id);
        boolean active = departures.findByTourIdOrderByStartDateAscStartTimeAsc(id).stream()
                .anyMatch(d -> d.state != TourDeparture.State.CANCELLED && d.taken > 0 && !startOf(d).isBefore(now()));
        if (active) throw TourException.state("A tour with sold future departures cannot be archived, cancel them first");
        t.status = Tour.Status.ARCHIVED;
        t.updatedAt = now();
        tours.save(t);
    }

    // ---- departures (partner) ----

    @Transactional
    public Departure addDeparture(UUID userId, UUID orgId, UUID tourId, DepartureRequest r) {
        requireTourManage(userId, orgId);
        Tour t = ownedBy(orgId, tourId);
        if (t.status == Tour.Status.ARCHIVED) throw TourException.state("The tour is archived");
        if (departures.findByTourIdOrderByStartDateAscStartTimeAsc(tourId).size() >= MAX_DEPARTURES) {
            throw new TourException(409, "TOUR_LIMIT", "A tour may have at most " + MAX_DEPARTURES + " departures");
        }
        TourDeparture d = new TourDeparture();
        d.id = UUID.randomUUID();
        d.tourId = tourId;
        d.state = TourDeparture.State.OPEN;
        d.createdAt = now();
        applyDeparture(d, r, 0);
        d.updatedAt = d.createdAt;
        return departure(departures.save(d), 0);
    }

    @Transactional
    public Departure updateDeparture(UUID userId, UUID orgId, UUID tourId, UUID departureId, DepartureRequest r) {
        requireTourManage(userId, orgId);
        ownedBy(orgId, tourId);
        TourDeparture d = lockedDepartureOf(tourId, departureId);
        if (d.state == TourDeparture.State.CANCELLED) throw TourException.state("A cancelled departure cannot be changed");
        int sold = (int) holds.soldPlaces(d.id);
        // taken counts HELD places too: a customer paying right now must get the date he saw
        if (d.taken > 0 && (r.date() != null && !r.date().equals(d.startDate) || r.time() != null && !r.time().equals(d.startTime))) {
            throw TourException.state("The date of a departure with held or sold places cannot change, cancel it instead");
        }
        applyDeparture(d, r, d.taken);
        d.updatedAt = now();
        return departure(departures.save(d), sold);
    }

    /** OPEN, GUARANTEED or CLOSED (stop sales). Cancelling has its own endpoint because it refunds every customer. */
    @Transactional
    public Departure setDepartureState(UUID userId, UUID orgId, UUID tourId, UUID departureId, String state) {
        requireTourManage(userId, orgId);
        ownedBy(orgId, tourId);
        TourDeparture d = lockedDepartureOf(tourId, departureId);
        if (d.state == TourDeparture.State.CANCELLED) throw TourException.state("A cancelled departure cannot be reopened");
        TourDeparture.State s;
        try {
            s = TourDeparture.State.valueOf(state == null ? "" : state.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            s = null;
        }
        if (s == null || s == TourDeparture.State.CANCELLED) {
            throw TourException.invalid("state", "state must be OPEN, GUARANTEED or CLOSED");
        }
        if (s == TourDeparture.State.GUARANTEED && d.state == TourDeparture.State.OPEN && d.minPeople != null) {
            // DECISIONS-3112 8.4 "Yine de yap": the agency runs the departure below the minimum, sales go on
            d.minDecidedAt = now();
            d.minDecidedBy = userId;
            log.info("Tour departure {} runs below its minimum by decision of the agency", d.id);
        }
        d.state = s;
        d.updatedAt = now();
        return departure(departures.save(d), (int) holds.soldPlaces(d.id));
    }

    @Transactional(readOnly = true)
    public List<TourDtos.ManifestRow> manifest(UUID userId, UUID orgId, UUID tourId, UUID departureId) {
        requireTourDesk(userId, orgId);
        ownedBy(orgId, tourId);
        departureOf(tourId, departureId);
        List<TourDtos.ManifestRow> rows = new ArrayList<>();
        List<TourHold> confirmed = new ArrayList<>(holds.findByDepartureIdAndStatusIn(departureId, List.of(TourHold.Status.CONFIRMED)));
        confirmed.sort(java.util.Comparator.comparing((TourHold h) -> h.createdAt).thenComparing(h -> h.id));
        int group = 0;
        for (TourHold h : confirmed) {
            group++;
            int index = 0;
            List<Map<String, Object>> people = TourHoldService.passengers(h.passengersJson);
            boolean named = people.stream().anyMatch(x -> Boolean.TRUE.equals(x.get("singleRoom")));
            for (Map<String, Object> p : people) {
                // false: everyone of this purchase shares double rooms; null: single rooms booked but not named per person
                Boolean single = h.singleRooms == 0 ? Boolean.FALSE : named ? Boolean.valueOf(Boolean.TRUE.equals(p.get("singleRoom"))) : null;
                Object guardian = p.get("guardianName");
                String g = guardian == null ? null : guardian + " " + p.getOrDefault("guardianPhone", "");
                rows.add(new TourDtos.ManifestRow(h.id, h.orderId, String.valueOf(p.get("name")),
                        ((Number) p.get("age")).intValue(), String.valueOf(p.get("identityMasked")), g == null ? null : g.trim(),
                        h.status.name(), h.contactPhone, str(p.get("identityType")), str(p.get("identityNumber")),
                        str(p.get("nationality")), str(p.get("birthDate")), h.contactEmail, h.singleRooms, str(p.get("phone")),
                        single, group, index++));
            }
        }
        return rows;
    }

    // ---- admin ----

    @Transactional(readOnly = true)
    public ManagedPage adminList(String role, Tour.Status status, int page, int size) {
        requireAdmin(role);
        int p = Math.max(page, 0);
        int s = Math.min(Math.max(size, 1), 100);
        Page<Tour> result = tours.findForAdmin(status, PageRequest.of(p, s));
        return new ManagedPage(result.getContent().stream().map(t -> managed(t, false)).toList(), p, s, result.getTotalElements());
    }

    /**
     * DECISIONS-3112 8.4 for operations: OPEN departures with a minimum whose decision day is within the reminder window or
     * has passed (overdue: no new bookings until the agency decides). Nothing is cancelled automatically.
     */
    @Transactional(readOnly = true)
    public List<TourDtos.MinDecision> adminMinDecisions(String role) {
        requireAdmin(role);
        LocalDate today = today();
        List<TourDtos.MinDecision> rows = new ArrayList<>();
        for (TourDeparture d : departures.findOpenWithMinimum(today,
                today.plusDays(TourRules.MIN_DECISION_DAYS + TourRules.MIN_REMINDER_DAYS_BEFORE))) {
            Tour t = tours.findById(d.tourId).orElse(null);
            if (t == null) continue;
            rows.add(new TourDtos.MinDecision(t.id, t.title, t.organizationId, t.agencyName, d.id, d.startDate, d.startTime,
                    d.minPeople, (int) holds.soldPlaces(d.id), TourRules.decisionDate(d.startDate, d.minPeople),
                    TourRules.waitsForMinDecision(d, today)));
        }
        return rows;
    }

    @Transactional(readOnly = true)
    public Managed adminGet(String role, UUID id) {
        requireAdmin(role);
        return managed(tours.findById(id).orElseThrow(TourException::notFound), true);
    }

    /** PENDING_REVIEW -> PUBLISHED. Needs an approved TÜRSAB document of the agency and one approved photo. */
    @Transactional
    public Managed publish(String role, UUID id) {
        requireAdmin(role);
        Tour t = tours.findById(id).orElseThrow(TourException::notFound);
        if (t.status != Tour.Status.PENDING_REVIEW) throw TourException.state("Only a tour in review can be published");
        if (tursabNumber(t.organizationId) == null) {
            throw new TourException(409, "AGENCY_NOT_VERIFIED", "The agency has no approved, valid TÜRSAB document");
        }
        if (validInsurance(documents, t.organizationId, today()) == null) {
            // TOUR-TRUST-CONTRACT 1: a new tour needs the compulsory package tour insurance (1618 sayılı Kanun m.12)
            throw new TourException(409, "INSURANCE_MISSING", "The agency has no approved, valid package tour insurance");
        }
        boolean photo = photos.findByTourIdOrderByPositionAsc(id).stream().anyMatch(ph -> ph.reviewStatus == TourPhoto.Review.APPROVED);
        if (!photo) throw new TourException(409, "PHOTO_NOT_APPROVED", "Approve at least one cover photo first");
        t.status = Tour.Status.PUBLISHED;
        t.rejectionReason = null;
        t.publishedAt = now();
        t.updatedAt = t.publishedAt;
        Managed out = managed(tours.save(t), true);
        new com.waylo.packagebookingservice.event.PartnerDecisionEvent(t.organizationId, "TOUR", t.title, "APPROVED",
                null, "/partner/tour/" + t.id, false).writeTo(outbox);
        return out;
    }

    /** PENDING_REVIEW or PUBLISHED -> REJECTED with a reason (5..500). */
    @Transactional
    public Managed reject(String role, UUID id, String reason) {
        requireAdmin(role);
        String r = reason == null ? "" : reason.trim();
        if (r.length() < 5 || r.length() > 500) throw TourException.invalid("reason", "Reason must be 5 to 500 characters");
        Tour t = tours.findById(id).orElseThrow(TourException::notFound);
        if (t.status != Tour.Status.PENDING_REVIEW && t.status != Tour.Status.PUBLISHED) {
            throw TourException.state("Only a tour in review or on sale can be returned");
        }
        t.status = Tour.Status.REJECTED;
        t.rejectionReason = r;
        t.updatedAt = now();
        Managed out = managed(tours.save(t), true);
        new com.waylo.packagebookingservice.event.PartnerDecisionEvent(t.organizationId, "TOUR", t.title, "RETURNED",
                r, "/partner/tour/" + t.id, false).writeTo(outbox);
        return out;
    }

    // ---- shared ----

    public Tour ownedBy(UUID orgId, UUID id) {
        Tour t = tours.findById(id).orElseThrow(TourException::notFound);
        if (!orgId.equals(t.organizationId)) throw TourException.notFound();
        return t;
    }

    private static String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }

    /** departureOf with the row lock (agency changes meet the GUARANTEE update and each other in order). */
    TourDeparture lockedDepartureOf(UUID tourId, UUID departureId) {
        return departures.lockById(departureId).filter(d -> d.tourId.equals(tourId))
                .orElseThrow(() -> new TourException(404, "DEPARTURE_NOT_FOUND", "Departure not found"));
    }

    public TourDeparture departureOf(UUID tourId, UUID departureId) {
        return departures.findById(departureId).filter(d -> d.tourId.equals(tourId))
                .orElseThrow(() -> new TourException(404, "DEPARTURE_NOT_FOUND", "Departure not found"));
    }

    static void requireAdmin(String role) {
        if (!"ADMIN".equals(role)) throw new AccessDeniedException("Administrator role required");
    }

    void requireTourManage(UUID userId, UUID orgId) {
        require(userId, orgId, "TOUR_MANAGE");
    }

    /** BUSINESS-STAFF-CONTRACT (D128): owner or ORGANIZATION_STAFF of the agency, for the participant list only. */
    public void requireTourDesk(UUID userId, UUID orgId) {
        require(userId, orgId, "TOUR_DESK");
    }

    /** True when the permission is granted, false when refused or when auth cannot answer (fail closed). */
    private boolean allows(UUID userId, UUID orgId, String permission) {
        try {
            AuthAccessClient.AccessDecision d = accessClient.check(userId, orgId, permission);
            return d != null && d.allowed();
        } catch (RuntimeException e) {
            log.warn("Authorization service unavailable for userId={}, permission={}", userId, permission);
            return false;
        }
    }

    /** The staff view of a tour: no tour price, child price, single supplement or departure price. */
    static Managed withoutPrices(Managed m) {
        List<Departure> deps = m.departures() == null ? List.of() : m.departures().stream()
                .map(d -> new Departure(d.id(), d.date(), d.time(), d.capacity(), d.free(), d.sold(), null, null,
                        d.minPeople(), d.state(), d.cancelReason(), d.freeCancelUntil(), d.refundsRunning(),
                        d.decisionDate(), d.decisionPending())).toList();
        return new Managed(m.id(), m.organizationId(), m.agencyName(), m.status(), m.rejectionReason(), m.title(),
                m.summary(), m.description(), m.departureCity(), m.places(), m.days(), m.nights(), m.plan(), m.included(),
                m.excluded(), m.meetingPoint(), m.languages(), m.minAge(), m.maxAge(), m.accessibilityNote(),
                m.freeCancelDays(), null, null, m.childMaxAge(), null, m.currency(), m.photos(), deps, m.submittedAt(),
                m.publishedAt(), m.updatedAt(), m.facts());
    }

    private void require(UUID userId, UUID orgId, String permission) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        AuthAccessClient.AccessDecision decision;
        try {
            decision = accessClient.check(userId, orgId, permission);
        } catch (RuntimeException e) {
            log.warn("Authorization service unavailable for userId={}, permission={}", userId, permission);
            throw new AuthorizationUnavailableException("Authorization service unavailable");
        }
        if (decision == null || !decision.allowed()) {
            throw new AccessDeniedException("Not allowed to manage tours of this organization");
        }
    }

    private String organizationName(UUID orgId) {
        AuthOrganizationClient.OrganizationDetail org;
        try {
            org = organizationClient.getOrganization(orgId);
        } catch (RuntimeException e) {
            throw new TourException(503, "ORGANIZATION_UNAVAILABLE", "Organization service unavailable");
        }
        if (org == null || org.name() == null || org.name().isBlank()) {
            throw new TourException(503, "ORGANIZATION_UNAVAILABLE", "Organization name unavailable");
        }
        String name = org.name().trim();
        return name.length() > 120 ? name.substring(0, 120) : name;
    }

    Managed managed(Tour t, boolean withChildren) {
        return managed(t, withChildren, withChildren);
    }

    Managed managed(Tour t, boolean withChildren, boolean withDepartures) {
        List<TourDtos.Photo> ph = withChildren ? photos.findByTourIdOrderByPositionAsc(t.id).stream()
                .map(p -> new TourDtos.Photo(p.id, p.position, p.reviewStatus.name(), p.rejectReason,
                        "/api/partner/organizations/" + t.organizationId + "/tours/" + t.id + "/photos/" + p.id)).toList() : List.of();
        List<Departure> deps = withDepartures ? departures.findByTourIdOrderByStartDateAscStartTimeAsc(t.id).stream()
                .map(d -> departure(d, (int) holds.soldPlaces(d.id), t.freeCancelDays,
                        d.state == TourDeparture.State.CANCELLED ? (int) holds.countRefundsRunning(d.id) : 0, today())).toList() : List.of();
        return new Managed(t.id, t.organizationId, t.agencyName, t.status.name(), t.rejectionReason, t.title, t.summary,
                t.description, t.departureCity, list(t.placesJson), t.days, t.nights, plan(t.planJson), list(t.includedJson),
                list(t.excludedJson), t.meetingPoint, t.languages, toInt(t.minAge), toInt(t.maxAge), t.accessibilityNote,
                toInt(t.freeCancelDays), t.priceAdult, t.priceChild, toInt(t.childMaxAge), t.singleSupplement, t.currency, ph,
                deps, t.submittedAt, t.publishedAt, t.updatedAt, facts(t));
    }

    Departure departure(TourDeparture d, int sold) {
        return departure(d, sold, null, 0, today());
    }

    static Departure departure(TourDeparture d, int sold, Short freeCancelDays, int refundsRunning) {
        return departure(d, sold, freeCancelDays, refundsRunning, LocalDate.now(ISTANBUL));
    }

    static Departure departure(TourDeparture d, int sold, Short freeCancelDays, int refundsRunning, LocalDate today) {
        int days = freeCancelDays == null || freeCancelDays < 1 || freeCancelDays > MAX_FREE_CANCEL_DAYS ? MAX_FREE_CANCEL_DAYS : freeCancelDays;
        return new Departure(d.id, d.startDate, d.startTime, d.capacity, d.free(), sold, d.priceAdult, d.priceChild,
                d.minPeople, d.state.name(), d.cancelReason, d.startDate.minusDays(days), refundsRunning,
                TourRules.decisionDate(d.startDate, d.minPeople), TourRules.waitsForMinDecision(d, today));
    }

    static String publicPhotoUrl(UUID tourId, UUID photoId) {
        return "/api/tours/" + tourId + "/photos/" + photoId;
    }

    /** Start of a departure (Istanbul). */
    static Instant startOf(TourDeparture d) {
        return d.startDate.atTime(d.startTime).atZone(ISTANBUL).toInstant();
    }

    void applyDeparture(TourDeparture d, DepartureRequest r, int taken) {
        if (r == null) throw TourException.invalid("date", "Body required");
        LocalDate oldDate = d.startDate;
        if (r.date() != null) d.startDate = r.date();
        if (r.time() != null) d.startTime = r.time();
        if (d.startDate == null) throw TourException.invalid("date", "date required");
        if (d.startTime == null) throw TourException.invalid("time", "time required");
        if (d.startDate.isBefore(today())) throw TourException.invalid("date", "The date is in the past");
        if (r.capacity() != null) d.capacity = r.capacity();
        if (d.capacity < 1 || d.capacity > 1000) throw TourException.invalid("capacity", "capacity must be 1 to 1000");
        if (d.capacity < taken) throw TourException.invalid("capacity", "capacity cannot be below the places already held or sold");
        if (r.priceAdult() != null && r.priceAdult().signum() <= 0) throw TourException.invalid("priceAdult", "must be above 0");
        if (r.priceChild() != null && r.priceChild().signum() < 0) throw TourException.invalid("priceChild", "must not be negative");
        if (r.minPeople() != null && (r.minPeople() < 1 || r.minPeople() > d.capacity)) {
            throw TourException.invalid("minPeople", "minPeople must be 1 to the capacity");
        }
        boolean minChanges = r.minPeople() != null && (!r.minPeople().equals(d.minPeople) || !d.startDate.equals(oldDate));
        if (minChanges && TourRules.decisionDate(d.startDate, r.minPeople()).isBefore(today())) {
            // DECISIONS-3112 8.4: a cancellation for too few participants must reach the customers 20 days before the start
            throw TourException.invalid("minPeople", "A minimum number of participants needs a departure at least "
                    + TourRules.MIN_DECISION_DAYS + " days ahead");
        }
        d.priceAdult = money(r.priceAdult());
        d.priceChild = money(r.priceChild());
        d.minPeople = r.minPeople();
    }

    /** Checks the draft and copies it into the tour. */
    void apply(Tour t, Request r) {
        if (r == null) throw TourException.invalid("title", "Body required");
        t.title = text(r.title(), "title", 5, 100, true);
        t.summary = text(r.summary(), "summary", 10, 300, true);
        t.description = text(r.description(), "description", 0, 4000, false);
        t.departureCity = text(r.departureCity(), "departureCity", 2, 80, true);
        t.placesJson = writeList(r.places(), "places", 30, 80);
        if (r.days() == null || r.days() < 1 || r.days() > 60) throw TourException.invalid("days", "days must be 1 to 60");
        int nights = r.nights() == null ? -1 : r.nights();
        if (nights < 0 || nights > r.days()) throw TourException.invalid("nights", "nights must be 0 to the number of days");
        t.days = r.days().shortValue();
        t.nights = (short) nights;
        List<PlanDay> plan = r.plan() == null ? List.of() : r.plan();
        if (plan.size() > 60) throw TourException.invalid("plan", "At most 60 days");
        List<PlanDay> cleanPlan = new ArrayList<>();
        for (PlanDay day : plan) {
            if (day == null || day.day() < 1 || day.day() > r.days()) throw TourException.invalid("plan", "Each day must be within the tour");
            cleanPlan.add(new PlanDay(day.day(), text(day.title(), "plan.title", 2, 120, true), text(day.text(), "plan.text", 0, 2000, false),
                    day.breakfast(), day.lunch(), day.dinner()));
        }
        t.planJson = JSON.writeValueAsString(cleanPlan);
        t.includedJson = writeList(r.included(), "included", 40, 200);
        t.excludedJson = writeList(r.excluded(), "excluded", 40, 200);
        t.meetingPoint = text(r.meetingPoint(), "meetingPoint", 0, 300, false);
        t.languages = text(r.languages(), "languages", 0, 200, false);
        if (r.minAge() != null && (r.minAge() < 0 || r.minAge() > 99)) throw TourException.invalid("minAge", "minAge must be 0 to 99");
        if (r.maxAge() != null && (r.maxAge() < 0 || r.maxAge() > 120)) throw TourException.invalid("maxAge", "maxAge must be 0 to 120");
        if (r.minAge() != null && r.maxAge() != null && r.maxAge() < r.minAge()) throw TourException.invalid("maxAge", "maxAge below minAge");
        t.minAge = r.minAge() == null ? null : r.minAge().shortValue();
        t.maxAge = r.maxAge() == null ? null : r.maxAge().shortValue();
        t.accessibilityNote = text(r.accessibilityNote(), "accessibilityNote", 0, 1000, false);
        // Paket Tur Sözleşmeleri Yönetmeliği m.16: no deduction until 30 days before the start; empty = 30
        int freeDays = r.freeCancelDays() == null ? MAX_FREE_CANCEL_DAYS : r.freeCancelDays();
        if (freeDays < 1 || freeDays > MAX_FREE_CANCEL_DAYS) {
            throw TourException.invalid("freeCancelDays", "freeCancelDays must be 1 to 30");
        }
        t.freeCancelDays = (short) freeDays;
        if (r.priceAdult() == null || r.priceAdult().signum() <= 0) throw TourException.invalid("priceAdult", "priceAdult must be above 0");
        if (r.priceChild() != null && r.priceChild().signum() < 0) throw TourException.invalid("priceChild", "must not be negative");
        if (r.priceChild() != null && r.childMaxAge() == null) throw TourException.invalid("childMaxAge", "Give the age limit of the child price");
        if (r.childMaxAge() != null && (r.childMaxAge() < 0 || r.childMaxAge() > 17)) throw TourException.invalid("childMaxAge", "childMaxAge must be 0 to 17");
        if (r.singleSupplement() != null && r.singleSupplement().signum() < 0) throw TourException.invalid("singleSupplement", "must not be negative");
        t.priceAdult = money(r.priceAdult());
        t.priceChild = money(r.priceChild());
        t.childMaxAge = r.priceChild() == null ? null : r.childMaxAge().shortValue();
        t.singleSupplement = money(r.singleSupplement());
        t.currency = "TRY";
        // TOUR-TRUST-CONTRACT 2: optional buyer facts, a draft without them stays valid
        TourDtos.BuyerFacts f = r.facts();
        t.hotel = f == null ? null : text(f.hotel(), "facts.hotel", 0, 300, false);
        t.vehicle = f == null ? null : text(f.vehicle(), "facts.vehicle", 0, 200, false);
        String rule = f == null ? null : text(f.roommateRule(), "facts.roommateRule", 0, 30, false);
        if (rule != null && !rule.equals("SINGLE_SUPPLEMENT") && !rule.equals("SHARE_SAME_GENDER")) {
            throw TourException.invalid("facts.roommateRule", "roommateRule must be SINGLE_SUPPLEMENT or SHARE_SAME_GENDER");
        }
        t.roommateRule = rule;
        String phone = f == null ? null : text(f.tripPhone(), "facts.tripPhone", 0, 30, false);
        if (phone != null && !phone.matches(TourRules.PHONE)) throw TourException.invalid("facts.tripPhone", "Geçerli bir telefon numarası girin.");
        t.tripPhone = phone;
        t.complaintContact = f == null ? null : text(f.complaintContact(), "facts.complaintContact", 0, 300, false);
        Integer close = f == null || f.salesCloseHours() == null ? Integer.valueOf(DEFAULT_SALES_CLOSE_HOURS) : f.salesCloseHours();
        if (close < 2 || close > 168) throw TourException.invalid("facts.salesCloseHours", "salesCloseHours must be 2 to 168");
        t.salesCloseHours = close.shortValue();
    }

    static final int DEFAULT_SALES_CLOSE_HOURS = 24;

    /** V59: how long before the start the sales of this tour's departures close. */
    static java.time.Duration salesClose(Tour t) {
        return java.time.Duration.ofHours(t.salesCloseHours == null ? DEFAULT_SALES_CLOSE_HOURS : t.salesCloseHours);
    }

    /** The buyer facts of a tour, null when none is filled (old tours). */
    static TourDtos.BuyerFacts facts(Tour t) {
        // always present since V59 (the sales close time); each text fact stays null when the agency did not fill it
        return new TourDtos.BuyerFacts(t.hotel, t.vehicle, t.roommateRule, t.tripPhone, t.complaintContact,
                t.salesCloseHours == null ? DEFAULT_SALES_CLOSE_HOURS : t.salesCloseHours.intValue());
    }

    private static BigDecimal money(BigDecimal v) {
        return v == null ? null : v.setScale(2, java.math.RoundingMode.HALF_EVEN);
    }

    private static String writeList(List<String> values, String field, int maxItems, int maxLen) {
        List<String> out = new ArrayList<>();
        if (values != null) {
            for (String v : values) {
                String s = text(v, field, 0, maxLen, false);
                if (s != null) out.add(s);
            }
        }
        if (out.size() > maxItems) throw TourException.invalid(field, "At most " + maxItems + " entries");
        return JSON.writeValueAsString(out);
    }

    static List<String> list(String json) {
        if (json == null || json.isBlank()) return List.of();
        return JSON.readValue(json, new TypeReference<List<String>>() { });
    }

    static List<PlanDay> plan(String json) {
        if (json == null || json.isBlank()) return List.of();
        return JSON.readValue(json, new TypeReference<List<PlanDay>>() { });
    }

    private static Integer toInt(Short s) {
        return s == null ? null : s.intValue();
    }

    private static String text(String value, String field, int min, int max, boolean required) {
        String v = value == null ? null : value.trim();
        if (v == null || v.isEmpty()) {
            if (required) throw TourException.invalid(field, field + " required");
            return null;
        }
        if (v.length() < min || v.length() > max) {
            throw TourException.invalid(field, field + " must be " + min + " to " + max + " characters");
        }
        return v;
    }

    static String fold(String s) {
        String from = "ÇĞİIÖŞÜÂÎÛçğıöşüâîû";
        String to = "cgiiosuaiucgiosuaiu";
        StringBuilder sb = new StringBuilder(s.length());
        for (char c : s.trim().toCharArray()) {
            int i = from.indexOf(c);
            sb.append(i >= 0 ? to.charAt(i) : c);
        }
        return sb.toString().toLowerCase(Locale.ROOT);
    }

    private Instant now() {
        return Instant.now(clock);
    }

    private LocalDate today() {
        return LocalDate.now(clock.withZone(ISTANBUL));
    }
}
