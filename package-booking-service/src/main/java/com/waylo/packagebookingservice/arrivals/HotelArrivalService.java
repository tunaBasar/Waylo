package com.waylo.packagebookingservice.arrivals;

import com.waylo.packagebookingservice.client.AuthAccessClient;
import com.waylo.packagebookingservice.client.CrmClient;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.AuthorizationUnavailableException;
import com.waylo.packagebookingservice.tenant.TenantContext;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** D133 "Gelenler": RESERVATION_READ, so owner, hotel owner, manager and staff of the organisation. */
@Service
public class HotelArrivalService {

    private static final Logger log = LoggerFactory.getLogger(HotelArrivalService.class);
    static final Set<String> KINDS = Set.of("ARRIVING", "DEPARTING", "IN_HOUSE");
    static final int MAX_SIZE = 100;

    public record ArrivalPage(List<HotelArrivalRow> items, int page, int size, long total) {}

    private final HotelArrivalRepository repository;
    private final AuthAccessClient access;
    private final CrmClient crm;

    public HotelArrivalService(HotelArrivalRepository repository, AuthAccessClient access, CrmClient crm) {
        this.repository = repository;
        this.access = access;
        this.crm = crm;
    }

    @Transactional(readOnly = true)
    public ArrivalPage list(UUID userId, UUID orgId, UUID hotelId, String kind, LocalDate day, String q, int page, int size) {
        if (userId == null) throw new AuthenticationRequiredException("Authentication required");
        if (hotelId == null || day == null || kind == null || !KINDS.contains(kind)) {
            throw new IllegalArgumentException("hotelId, day and kind (ARRIVING, DEPARTING, IN_HOUSE) are required");
        }
        AuthAccessClient.AccessDecision d;
        try {
            d = access.check(userId, orgId, "RESERVATION_READ");
        } catch (RuntimeException e) {
            throw new AuthorizationUnavailableException("Authorization service unavailable");
        }
        if (d == null || !d.allowed()) throw new AccessDeniedException("Not allowed to view reservations of this organization");
        // D148: the reception of hotel A reads the list of hotel A only
        if (!com.waylo.packagebookingservice.client.HotelScope.of(d).covers(hotelId)) {
            throw new AccessDeniedException("Not allowed to view reservations of this hotel");
        }
        TenantContext.authorizePartner(orgId);
        String like = q == null || q.isBlank() ? "" : "%" + q.trim().toLowerCase(Locale.forLanguageTag("tr")) + "%";
        Page<HotelArrivalRow> p = repository.find(orgId, hotelId, kind, day, like,
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), MAX_SIZE)));
        return new ArrivalPage(withBookers(p.getContent()), p.getNumber(), p.getSize(), p.getTotalElements());
    }

    /**
     * y6: a stay whose order holds no guest name (the name is optional at booking) shows the customer's display name, so
     * the reception never reads an empty row. Best effort: crm down leaves the names out, the list still loads.
     */
    List<HotelArrivalRow> withBookers(List<HotelArrivalRow> rows) {
        List<UUID> ids = rows.stream().filter(r -> !r.hasGuestName() && r.customerId() != null)
                .map(HotelArrivalRow::customerId).distinct().toList();
        if (ids.isEmpty()) return rows;
        Map<String, String> names;
        try {
            CrmClient.Envelope<Map<String, String>> env = crm.displayNames(ids.stream().map(UUID::toString).collect(Collectors.joining(",")));
            names = env == null || env.data() == null ? Map.of() : env.data();
        } catch (RuntimeException e) {
            log.warn("Booker names unavailable: {}", e.getMessage());
            return rows;
        }
        return rows.stream().map(r -> r.hasGuestName() || r.customerId() == null ? r
                : r.withBooker(blankToNull(names.get(r.customerId().toString())))).toList();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
