package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.Rental;
import com.waylo.carrentalservice.dto.CarDtos.RentalResponse;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import com.waylo.carrentalservice.repository.RentalRepository;
import com.waylo.carrentalservice.service.RentalReturnService.Phase;
import com.waylo.carrentalservice.service.RentalReturnService.RentalState;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

/**
 * Partner "Kiralamalar" with pages on the server (hog 01.01.2027): one phase tab at a time (the daily work first:
 * pickups soonest first, running rentals by their return), search in the order code, the licence name or the plate,
 * an optional day of pickup or return. Page, count, tab numbers, licences, returns and phones are one query (or one
 * crm call) each, whatever the page size. Owner and staff (RENTAL_DESK) see the same list.
 */
@Service
public class RentalListService {

    public static final int MAX_SIZE = 100;
    static final int DEFAULT_SIZE = 50;

    public record Filter(Phase phase, String q, LocalDate day, int page, int size) { }

    public record RentalPage(List<RentalResponse> items, List<RentalState> states, Map<Phase, Long> counts,
                             int page, int size, long total) { }

    private final AuthGateway auth;
    private final RentalRepository rentals;
    private final FleetService fleet;
    private final RentalReturnService returns;
    private final Clock clock;

    public RentalListService(AuthGateway auth, RentalRepository rentals, FleetService fleet, RentalReturnService returns, Clock clock) {
        this.auth = auth;
        this.rentals = rentals;
        this.fleet = fleet;
        this.returns = returns;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public RentalPage list(UUID userId, UUID orgId, Filter f) {
        auth.requireRentalDesk(userId, orgId);
        Phase phase = f.phase() == null ? Phase.TO_PICK_UP : f.phase();
        int size = Math.min(Math.max(f.size() <= 0 ? DEFAULT_SIZE : f.size(), 1), MAX_SIZE);
        int page = Math.max(f.page(), 0);
        Instant now = clock.instant();
        Instant cutoff = now.minus(RentalReturnService.OVERDUE_AFTER);
        boolean hasDay = f.day() != null;
        Instant dayFrom = hasDay ? f.day().atStartOfDay(CarSettings.ZONE).toInstant() : now;
        Instant dayTo = hasDay ? f.day().plusDays(1).atStartOfDay(CarSettings.ZONE).toInstant() : now;
        Page<Rental> p = rentals.page(orgId, phase.name(), cutoff, pattern(f.q()), hasDay, dayFrom, dayTo, PageRequest.of(page, size));
        List<Rental> list = p.getContent();
        Map<UUID, Instant> recorded = returns.firstRecorded(list.stream().map(r -> r.id).toList());
        List<RentalState> states = list.stream().map(r -> {
            Instant rec = recorded.get(r.id);
            Phase ph = RentalReturnService.phase(r, rec != null, now);
            return new RentalState(r.id, ph, r.pickedUpAt, rec, ph == Phase.RETURN_PENDING);
        }).toList();
        Map<Phase, Long> counts = new EnumMap<>(Phase.class);
        for (Phase x : Phase.values()) counts.put(x, 0L);
        for (Object[] row : rentals.phaseCounts(orgId, cutoff)) counts.put(Phase.valueOf((String) row[0]), ((Number) row[1]).longValue());
        return new RentalPage(fleet.withPhones(fleet.withLicences(list)), states, counts, page, size, p.getTotalElements());
    }

    /** "%abc%" lower case, "#" of an order code removed; '' for no search (the query compares with ''). */
    static String pattern(String q) {
        if (q == null) return "";
        String s = q.trim().replaceFirst("^#", "").replace("%", "").replace("_", "").toLowerCase(Locale.ROOT);
        if (s.length() < 2) return "";
        return "%" + s + "%";
    }

    public static Phase phaseOf(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return Phase.valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new BusinessRuleException("INVALID_PHASE", "phase must be TO_PICK_UP, ON_RENT, RETURN_PENDING, COMPLETED or CANCELLED");
        }
    }
}
