package com.waylo.packagebookingservice.arrivals;

import com.waylo.packagebookingservice.client.AuthAccessClient;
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
import java.util.Set;
import java.util.UUID;

/** D133 "Gelenler": RESERVATION_READ, so owner, hotel owner, manager and staff of the organisation. */
@Service
public class HotelArrivalService {

    static final Set<String> KINDS = Set.of("ARRIVING", "DEPARTING", "IN_HOUSE");
    static final int MAX_SIZE = 100;

    public record ArrivalPage(List<HotelArrivalRow> items, int page, int size, long total) {}

    private final HotelArrivalRepository repository;
    private final AuthAccessClient access;

    public HotelArrivalService(HotelArrivalRepository repository, AuthAccessClient access) {
        this.repository = repository;
        this.access = access;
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
        TenantContext.authorizePartner(orgId);
        String like = q == null || q.isBlank() ? "" : "%" + q.trim().toLowerCase(Locale.forLanguageTag("tr")) + "%";
        Page<HotelArrivalRow> p = repository.find(orgId, hotelId, kind, day, like,
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), MAX_SIZE)));
        return new ArrivalPage(p.getContent(), p.getNumber(), p.getSize(), p.getTotalElements());
    }
}
