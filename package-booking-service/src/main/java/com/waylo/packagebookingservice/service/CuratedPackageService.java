package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.client.AuthOrganizationClient;
import com.waylo.packagebookingservice.client.HotelServiceClient;
import com.waylo.packagebookingservice.domain.CuratedPackage;
import com.waylo.packagebookingservice.domain.CuratedPackage.OwnerType;
import com.waylo.packagebookingservice.domain.CuratedPackage.Status;
import com.waylo.packagebookingservice.domain.CuratedPackage.TransportMode;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.event.CuratedPackageEventPublisher;
import com.waylo.packagebookingservice.event.CuratedPackageReviewedEvent;
import com.waylo.packagebookingservice.dto.CuratedPackageDtos;
import com.waylo.packagebookingservice.dto.CuratedPackageDtos.ManagedPackage;
import com.waylo.packagebookingservice.dto.CuratedPackageDtos.ManagedPage;
import com.waylo.packagebookingservice.dto.CuratedPackageDtos.PublicPackage;
import com.waylo.packagebookingservice.dto.CuratedPackageDtos.PublicPage;
import com.waylo.packagebookingservice.dto.CuratedPackageDtos.Request;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.AuthorizationUnavailableException;
import com.waylo.packagebookingservice.exception.CuratedPackageException;
import com.waylo.packagebookingservice.repository.CuratedPackageRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import feign.FeignException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * D118 curated packages (CURATED-PACKAGES-CONTRACT.md): validation (section 2), states (section 3) and the reads of
 * section 4. The table has no RLS policy, so partner scoping is done here: a package of another organization is 404.
 */
@Service
public class CuratedPackageService {

    static final int PARTNER_LIMIT = 50;
    static final String WAYLO_NAME = "Waylo";
    static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");
    static final Set<String> CAR_CATEGORIES =
            Set.of("ECONOMY", "COMPACT", "MIDSIZE", "FULLSIZE", "SUV", "MINIVAN", "VAN", "LUXURY");
    /** Paid-or-later order statuses for orderCount (OrderStatus has no separate paid state: CONFIRMED = paid). */
    static final List<OrderStatus> SOLD_STATUSES = List.of(OrderStatus.CONFIRMED);

    private static final Logger log = LoggerFactory.getLogger(CuratedPackageService.class);

    private final CuratedPackageRepository repository;
    private final OrderRepository orderRepository;
    private final HotelServiceClient hotelClient;
    private final AuthOrganizationClient organizationClient;
    private final AuthAccessClient accessClient;
    private final Clock clock;
    private final CuratedPackageEventPublisher events;

    /** Without the review event publisher (unit tests of the rules that do not publish). */
    public CuratedPackageService(CuratedPackageRepository repository, OrderRepository orderRepository,
                                 HotelServiceClient hotelClient, AuthOrganizationClient organizationClient,
                                 AuthAccessClient accessClient, Clock clock) {
        this(repository, orderRepository, hotelClient, organizationClient, accessClient, clock, null);
    }

    @Autowired
    public CuratedPackageService(CuratedPackageRepository repository, OrderRepository orderRepository,
                                 HotelServiceClient hotelClient, AuthOrganizationClient organizationClient,
                                 AuthAccessClient accessClient, Clock clock, CuratedPackageEventPublisher events) {
        this.repository = repository;
        this.orderRepository = orderRepository;
        this.hotelClient = hotelClient;
        this.organizationClient = organizationClient;
        this.accessClient = accessClient;
        this.clock = clock;
        this.events = events;
    }

    // ---- public (4.1) ----

    @Transactional(readOnly = true)
    public PublicPage publicList(String city, int page, int size) {
        return publicList(city, null, null, page, size);
    }

    /** z4: dateFrom/dateTo keep packages whose whole trip (start to check-out) fits the range; both optional. */
    @Transactional(readOnly = true)
    public PublicPage publicList(String city, LocalDate dateFrom, LocalDate dateTo, int page, int size) {
        int p = Math.max(page, 0);
        int s = Math.min(Math.max(size, 1), 50);
        String folded = city == null || city.isBlank() ? null : fold(city);
        if (dateFrom != null && dateTo != null && dateTo.isBefore(dateFrom)) {
            throw CuratedPackageException.invalid("dateTo", "dateTo must not be before dateFrom");
        }
        Page<CuratedPackage> result = dateFrom == null && dateTo == null
                ? repository.findPublic(today(), folded, PageRequest.of(p, s))
                : repository.findPublicInDates(today(), folded, dateFrom, dateTo, PageRequest.of(p, s));
        return new PublicPage(result.getContent().stream().map(CuratedPackageDtos::toPublic).toList(), p, s,
                result.getTotalElements());
    }

    @Transactional(readOnly = true)
    public PublicPackage publicGet(UUID id) {
        CuratedPackage p = repository.findById(id).orElseThrow(CuratedPackageException::notFound);
        if (p.getStatus() != Status.PUBLISHED) {
            throw CuratedPackageException.notFound();
        }
        return CuratedPackageDtos.toPublic(p);
    }

    /** 4.4: the order may carry the package only while it is PUBLISHED, else 422 PACKAGE_UNAVAILABLE. */
    @Transactional(readOnly = true)
    public void requirePublished(UUID id) {
        CuratedPackage p = repository.findById(id).orElse(null);
        if (p == null || p.getStatus() != Status.PUBLISHED) {
            throw CuratedPackageException.unavailable();
        }
    }

    // ---- partner (4.2) ----

    @Transactional(readOnly = true)
    public List<ManagedPackage> partnerList(UUID userId, UUID orgId) {
        requirePackageManage(userId, orgId);
        List<CuratedPackage> list = repository.findByOrganizationIdAndStatusNotOrderByUpdatedAtDesc(orgId, Status.ARCHIVED);
        Map<UUID, Long> counts = orderCounts(list.stream().map(CuratedPackage::getId).toList());
        return list.stream().map(p -> CuratedPackageDtos.toManaged(p, counts.getOrDefault(p.getId(), 0L))).toList();
    }

    @Transactional
    public ManagedPackage partnerCreate(UUID userId, UUID orgId, Request request) {
        requirePackageManage(userId, orgId);
        if (repository.countByOrganizationIdAndStatusNot(orgId, Status.ARCHIVED) >= PARTNER_LIMIT) {
            throw CuratedPackageException.limit();
        }
        CuratedPackage p = new CuratedPackage();
        p.setOwnerType(OwnerType.PARTNER);
        p.setOrganizationId(orgId);
        p.setCreatedBy(userId);
        p.setStatus(Status.DRAFT);
        apply(p, request);
        p.setCreatorName(organizationName(orgId));
        Instant now = now();
        p.setCreatedAt(now);
        p.setUpdatedAt(now);
        return managed(repository.save(p));
    }

    @Transactional(readOnly = true)
    public ManagedPackage partnerGet(UUID userId, UUID orgId, UUID id) {
        requirePackageManage(userId, orgId);
        return managed(ownedBy(orgId, id));
    }

    @Transactional
    public ManagedPackage partnerUpdate(UUID userId, UUID orgId, UUID id, Request request) {
        requirePackageManage(userId, orgId);
        CuratedPackage p = ownedBy(orgId, id);
        if (p.getStatus() != Status.DRAFT && p.getStatus() != Status.REJECTED) {
            throw CuratedPackageException.notEditable();
        }
        apply(p, request);
        p.setCreatorName(organizationName(orgId));
        p.setUpdatedAt(now());
        return managed(repository.save(p));
    }

    @Transactional
    public ManagedPackage submit(UUID userId, UUID orgId, UUID id) {
        requirePackageManage(userId, orgId);
        CuratedPackage p = ownedBy(orgId, id);
        if (p.getStatus() != Status.DRAFT && p.getStatus() != Status.REJECTED) {
            throw CuratedPackageException.state("Only a draft or rejected package can be submitted");
        }
        requireWindowOpen(p);
        Instant now = now();
        p.setStatus(Status.PENDING_REVIEW);
        p.setRejectionReason(null);
        p.setSubmittedAt(now);
        p.setUpdatedAt(now);
        return managed(repository.save(p));
    }

    @Transactional
    public ManagedPackage withdraw(UUID userId, UUID orgId, UUID id) {
        requirePackageManage(userId, orgId);
        CuratedPackage p = ownedBy(orgId, id);
        if (p.getStatus() != Status.PENDING_REVIEW && p.getStatus() != Status.PUBLISHED) {
            throw CuratedPackageException.state("Only a package in review or on sale can be withdrawn");
        }
        p.setStatus(Status.DRAFT);
        p.setUpdatedAt(now());
        return managed(repository.save(p));
    }

    @Transactional
    public void partnerArchive(UUID userId, UUID orgId, UUID id) {
        requirePackageManage(userId, orgId);
        archive(ownedBy(orgId, id));
    }

    // ---- admin (4.3) ----

    @Transactional(readOnly = true)
    public ManagedPage adminList(String role, Status status, OwnerType ownerType, int page, int size) {
        requireAdmin(role);
        int pg = Math.max(page, 0);
        int s = Math.min(Math.max(size, 1), 100);
        Page<CuratedPackage> result = repository.findForAdmin(status, ownerType, PageRequest.of(pg, s));
        Map<UUID, Long> counts = orderCounts(result.getContent().stream().map(CuratedPackage::getId).toList());
        return new ManagedPage(result.getContent().stream()
                .map(p -> CuratedPackageDtos.toManaged(p, counts.getOrDefault(p.getId(), 0L))).toList(),
                pg, s, result.getTotalElements());
    }

    @Transactional(readOnly = true)
    public ManagedPackage adminGet(String role, UUID id) {
        requireAdmin(role);
        return managed(repository.findById(id).orElseThrow(CuratedPackageException::notFound));
    }

    @Transactional
    public ManagedPackage adminCreate(String role, UUID userId, Request request) {
        requireAdmin(role);
        if (userId == null) {
            throw new AuthenticationRequiredException("Authentication required");
        }
        CuratedPackage p = new CuratedPackage();
        p.setOwnerType(OwnerType.WAYLO);
        p.setOrganizationId(null);
        p.setCreatorName(WAYLO_NAME);
        p.setCreatedBy(userId);
        p.setStatus(Status.DRAFT);
        apply(p, request);
        Instant now = now();
        p.setCreatedAt(now);
        p.setUpdatedAt(now);
        return managed(repository.save(p));
    }

    @Transactional
    public ManagedPackage adminUpdate(String role, UUID id, Request request) {
        requireAdmin(role);
        CuratedPackage p = repository.findById(id).orElseThrow(CuratedPackageException::notFound);
        if (p.getOwnerType() != OwnerType.WAYLO || p.getStatus() != Status.DRAFT) {
            throw CuratedPackageException.notEditable();
        }
        apply(p, request);
        p.setUpdatedAt(now());
        return managed(repository.save(p));
    }

    /** WAYLO DRAFT -> PUBLISHED, PARTNER PENDING_REVIEW -> PUBLISHED (approve). */
    @Transactional
    public ManagedPackage publish(String role, UUID id) {
        requireAdmin(role);
        CuratedPackage p = repository.findById(id).orElseThrow(CuratedPackageException::notFound);
        Status required = p.getOwnerType() == OwnerType.WAYLO ? Status.DRAFT : Status.PENDING_REVIEW;
        if (p.getStatus() != required) {
            throw CuratedPackageException.state("Package cannot be published in its current state");
        }
        requireWindowOpen(p);
        Instant now = now();
        p.setStatus(Status.PUBLISHED);
        p.setRejectionReason(null);
        p.setPublishedAt(now);
        p.setUpdatedAt(now);
        if (p.getOwnerType() == OwnerType.PARTNER) {
            reviewed(p, CuratedPackageReviewedEvent.PUBLISHED, null);
        }
        return managed(repository.save(p));
    }

    /** PARTNER PENDING_REVIEW or PUBLISHED -> REJECTED with a reason (5..500 chars). */
    @Transactional
    public ManagedPackage reject(String role, UUID id, String reason) {
        requireAdmin(role);
        String r = reason == null ? "" : reason.trim();
        if (r.length() < 5 || r.length() > 500) {
            throw CuratedPackageException.invalid("reason", "Reason must be 5 to 500 characters");
        }
        CuratedPackage p = repository.findById(id).orElseThrow(CuratedPackageException::notFound);
        if (p.getOwnerType() != OwnerType.PARTNER
                || (p.getStatus() != Status.PENDING_REVIEW && p.getStatus() != Status.PUBLISHED)) {
            throw CuratedPackageException.state("Package cannot be rejected in its current state");
        }
        String decision = p.getStatus() == Status.PUBLISHED
                ? CuratedPackageReviewedEvent.TAKEN_DOWN : CuratedPackageReviewedEvent.REJECTED;
        p.setStatus(Status.REJECTED);
        p.setRejectionReason(r);
        p.setUpdatedAt(now());
        reviewed(p, decision, r);
        return managed(repository.save(p));
    }

    /** D118 section 9: outbox event in the same transaction, PARTNER packages only (callers check the owner). */
    private void reviewed(CuratedPackage p, String decision, String reason) {
        if (events != null) {
            events.publishReviewed(new CuratedPackageReviewedEvent(p.getId(), p.getOrganizationId(), p.getTitle(),
                    decision, reason));
        }
    }

    /** WAYLO PUBLISHED -> DRAFT. */
    @Transactional
    public ManagedPackage unpublish(String role, UUID id) {
        requireAdmin(role);
        CuratedPackage p = repository.findById(id).orElseThrow(CuratedPackageException::notFound);
        if (p.getOwnerType() != OwnerType.WAYLO || p.getStatus() != Status.PUBLISHED) {
            throw CuratedPackageException.state("Only a published Waylo package can be unpublished");
        }
        p.setStatus(Status.DRAFT);
        p.setUpdatedAt(now());
        return managed(repository.save(p));
    }

    @Transactional
    public void adminArchive(String role, UUID id) {
        requireAdmin(role);
        archive(repository.findById(id).orElseThrow(CuratedPackageException::notFound));
    }

    // ---- helpers ----

    private void archive(CuratedPackage p) {
        if (p.getStatus() == Status.ARCHIVED) {
            throw CuratedPackageException.state("Package is already archived");
        }
        p.setStatus(Status.ARCHIVED);
        p.setUpdatedAt(now());
        repository.save(p);
    }

    private CuratedPackage ownedBy(UUID orgId, UUID id) {
        CuratedPackage p = repository.findById(id).orElseThrow(CuratedPackageException::notFound);
        if (p.getOwnerType() != OwnerType.PARTNER || !orgId.equals(p.getOrganizationId())) {
            throw CuratedPackageException.notFound();
        }
        return p;
    }

    private void requireWindowOpen(CuratedPackage p) {
        if (p.getStartTo() != null && p.getStartTo().isBefore(today())) {
            throw CuratedPackageException.invalid("startTo", "The last check-in date is in the past");
        }
    }

    static void requireAdmin(String role) {
        if (!"ADMIN".equals(role)) {
            throw new AccessDeniedException("Administrator role required");
        }
    }

    private void requirePackageManage(UUID userId, UUID orgId) {
        if (userId == null) {
            throw new AuthenticationRequiredException("Authentication required");
        }
        AuthAccessClient.AccessDecision decision;
        try {
            decision = accessClient.check(userId, orgId, "PACKAGE_MANAGE");
        } catch (RuntimeException e) {
            log.warn("Authorization service unavailable for userId={}, permission=PACKAGE_MANAGE", userId);
            throw new AuthorizationUnavailableException("Authorization service unavailable");
        }
        if (decision == null || !decision.allowed()) {
            throw new AccessDeniedException("Not allowed to manage packages of this organization");
        }
    }

    private String organizationName(UUID orgId) {
        AuthOrganizationClient.OrganizationDetail org;
        try {
            org = organizationClient.getOrganization(orgId);
        } catch (RuntimeException e) {
            log.warn("Organization lookup failed for {}", orgId);
            throw new CuratedPackageException(503, "ORGANIZATION_UNAVAILABLE", "Organization service unavailable", null);
        }
        if (org == null || org.name() == null || org.name().isBlank()) {
            throw new CuratedPackageException(503, "ORGANIZATION_UNAVAILABLE", "Organization name unavailable", null);
        }
        String name = org.name().trim();
        return name.length() > 120 ? name.substring(0, 120) : name;
    }

    private ManagedPackage managed(CuratedPackage p) {
        return CuratedPackageDtos.toManaged(p, orderCounts(List.of(p.getId())).getOrDefault(p.getId(), 0L));
    }

    private Map<UUID, Long> orderCounts(List<UUID> ids) {
        Map<UUID, Long> out = new HashMap<>();
        if (ids.isEmpty()) {
            return out;
        }
        List<Object[]> rows = orderRepository.countByCuratedPackageIds(ids, SOLD_STATUSES);
        if (rows != null) {
            for (Object[] row : rows) {
                out.put((UUID) row[0], ((Number) row[1]).longValue());
            }
        }
        return out;
    }

    /** Section 2: checks the request and copies it plus the hotel snapshot into the package. */
    void apply(CuratedPackage p, Request r) {
        if (r == null) {
            throw CuratedPackageException.invalid("title", "Body required");
        }
        String title = text(r.title(), "title", 5, 80, true);
        String summary = text(r.summary(), "summary", 10, 200, true);
        String description = text(r.description(), "description", 0, 2000, false);
        if (r.nights() == null || r.nights() < 1 || r.nights() > 21) {
            throw CuratedPackageException.invalid("nights", "Nights must be 1 to 21");
        }
        if (r.startFrom() != null && r.startTo() != null && r.startTo().isBefore(r.startFrom())) {
            throw CuratedPackageException.invalid("startTo", "The last check-in date is before the first");
        }
        TransportMode mode;
        try {
            mode = r.transportMode() == null ? null : TransportMode.valueOf(r.transportMode().trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            mode = null;
        }
        if (mode == null) {
            throw CuratedPackageException.invalid("transportMode", "Transport mode must be FLIGHT, BUS or NONE");
        }
        String carCategory = r.carCategory() == null || r.carCategory().isBlank() ? null
                : r.carCategory().trim().toUpperCase(Locale.ROOT);
        if (carCategory != null && !CAR_CATEGORIES.contains(carCategory)) {
            throw CuratedPackageException.invalid("carCategory", "Unknown car category");
        }
        String carBranchName = null;
        if (r.carBranchId() != null) {
            carBranchName = text(r.carBranchName(), "carBranchName", 2, 200, true);
        } else {
            carCategory = null;
        }
        if (r.hotelId() == null) {
            throw CuratedPackageException.invalid("hotelId", "Hotel required");
        }
        HotelServiceClient.HotelDto hotel = hotel(r.hotelId());
        String city = hotel.city() == null ? "" : hotel.city().trim();
        if (city.isEmpty()) {
            throw CuratedPackageException.invalid("hotelId", "Hotel has no city");
        }
        String originCity = null;
        if (mode != TransportMode.NONE) {
            originCity = text(r.originCity(), "originCity", 2, 80, true);
            if (fold(originCity).equals(fold(city))) {
                throw CuratedPackageException.invalid("originCity", "Origin city must differ from the package city");
            }
        }
        String roomTypeName = null;
        if (r.roomTypeId() != null) {
            roomTypeName = roomTypeName(r.hotelId(), r.roomTypeId(), r.roomTypeName());
        }

        p.setTitle(title);
        p.setSummary(summary);
        p.setDescription(description);
        p.setNights(r.nights().shortValue());
        p.setStartFrom(r.startFrom());
        p.setStartTo(r.startTo());
        p.setHotelId(hotel.id() == null ? r.hotelId() : hotel.id());
        p.setHotelName(truncate(hotel.name(), 200));
        p.setHotelStars(hotel.starRating() > 0 ? (short) hotel.starRating() : null);
        p.setCoverMediaId(hotel.coverMediaId());
        p.setCoverCredit(truncate(hotel.coverCredit(), 300));
        p.setCity(truncate(city, 80));
        p.setRoomTypeId(r.roomTypeId());
        p.setRoomTypeName(roomTypeName);
        p.setTransportMode(mode);
        p.setOriginCity(originCity);
        p.setCarBranchId(r.carBranchId());
        p.setCarBranchName(carBranchName);
        p.setCarCategory(carCategory);
    }

    private HotelServiceClient.HotelDto hotel(UUID hotelId) {
        HotelServiceClient.Envelope<HotelServiceClient.HotelDto> env;
        try {
            env = hotelClient.getHotel(hotelId);
        } catch (FeignException.NotFound e) {
            throw CuratedPackageException.invalid("hotelId", "Hotel not found");
        } catch (RuntimeException e) {
            log.warn("Hotel lookup failed for {}", hotelId);
            throw new CuratedPackageException(503, "HOTEL_UNAVAILABLE", "Hotel service unavailable", null);
        }
        HotelServiceClient.HotelDto hotel = env == null ? null : env.data();
        if (hotel == null || hotel.name() == null) {
            throw CuratedPackageException.invalid("hotelId", "Hotel not found");
        }
        if (!hotel.active()) {
            throw CuratedPackageException.invalid("hotelId", "Hotel is not active");
        }
        return hotel;
    }

    /** The room type must belong to the hotel (hotel-service 404 otherwise). Falls back to the sent name when unreachable. */
    private String roomTypeName(UUID hotelId, UUID roomTypeId, String sentName) {
        try {
            HotelServiceClient.Envelope<HotelServiceClient.RoomTypeDto> env = hotelClient.getRoomType(hotelId, roomTypeId);
            HotelServiceClient.RoomTypeDto rt = env == null ? null : env.data();
            if (rt != null && rt.name() != null && !rt.name().isBlank()
                    && (rt.hotelId() == null || rt.hotelId().equals(hotelId))) {
                return truncate(rt.name().trim(), 200);
            }
            if (rt != null && rt.hotelId() != null && !rt.hotelId().equals(hotelId)) {
                throw CuratedPackageException.invalid("roomTypeId", "Room type does not belong to the hotel");
            }
        } catch (FeignException.NotFound e) {
            throw CuratedPackageException.invalid("roomTypeId", "Room type does not belong to the hotel");
        } catch (CuratedPackageException e) {
            throw e;
        } catch (RuntimeException e) {
            log.warn("Room type lookup failed for {}, using the sent name", roomTypeId);
        }
        return text(sentName, "roomTypeName", 2, 200, true);
    }

    private static String text(String value, String field, int min, int max, boolean required) {
        String v = value == null ? null : value.trim();
        if (v == null || v.isEmpty()) {
            if (required) {
                throw CuratedPackageException.invalid(field, field + " required");
            }
            return null;
        }
        if (v.length() < min || v.length() > max) {
            throw CuratedPackageException.invalid(field, field + " must be " + min + " to " + max + " characters");
        }
        return v;
    }

    private static String truncate(String v, int max) {
        if (v == null) return null;
        return v.length() > max ? v.substring(0, max) : v;
    }

    /** Case and Turkish-diacritics folding, the same mapping as CuratedPackageRepository.FOLD_CITY. */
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
