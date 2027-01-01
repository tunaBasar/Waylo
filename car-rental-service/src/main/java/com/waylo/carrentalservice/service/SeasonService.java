package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.CategoryRate;
import com.waylo.carrentalservice.domain.CategoryRateSeason;
import com.waylo.carrentalservice.dto.SeasonDtos.*;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import com.waylo.carrentalservice.exception.ResourceNotFoundException;
import com.waylo.carrentalservice.repository.CategoryRateRepository;
import com.waylo.carrentalservice.repository.CategoryRateSeasonRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.util.*;

/**
 * D125 CAR-SEASON-PRICES-CONTRACT: season prices of the partner's rates. Every write locks the rate rows first
 * (the V15 trigger does the same), so two parallel requests never store overlapping seasons.
 */
@Service
public class SeasonService {

    static final int MAX_SEASONS = 60;
    static final Set<Integer> ROUNDINGS = Set.of(1, 5, 10, 50);
    static final BigDecimal MIN_PERCENT = BigDecimal.valueOf(-90);
    static final BigDecimal MAX_PERCENT = BigDecimal.valueOf(300);

    private final AuthGateway auth;
    private final Clock clock;
    private final CategoryRateRepository rates;
    private final CategoryRateSeasonRepository seasons;

    public SeasonService(AuthGateway auth, Clock clock, CategoryRateRepository rates, CategoryRateSeasonRepository seasons) {
        this.auth = auth;
        this.clock = clock;
        this.rates = rates;
        this.seasons = seasons;
    }

    private LocalDate today() { return LocalDate.now(clock.withZone(CarSettings.ZONE)); }

    @Transactional(readOnly = true)
    public List<SeasonResponse> list(UUID userId, UUID orgId, UUID rateId) {
        auth.requireFleetManager(userId, orgId);
        ownRate(orgId, rateId);
        return seasons.findByRateIdOrderByValidFrom(rateId).stream().map(SeasonResponse::of).toList();
    }

    /** Every season of the company's rates, for the rate list. */
    @Transactional(readOnly = true)
    public List<SeasonResponse> listAll(UUID userId, UUID orgId) {
        auth.requireFleetManager(userId, orgId);
        List<UUID> ids = rates.findByOrganizationId(orgId).stream().map(r -> r.id).toList();
        if (ids.isEmpty()) return List.of();
        return seasons.findByRateIdInOrderByValidFrom(ids).stream().map(SeasonResponse::of).toList();
    }

    @Transactional
    public SeasonResponse create(UUID userId, UUID orgId, UUID rateId, SeasonRequest req) {
        auth.requireFleetManager(userId, orgId);
        CategoryRate rate = lockOwn(orgId, List.of(rateId)).get(0);
        checkRange(req.validFrom(), req.validTo());
        List<CategoryRateSeason> existing = seasons.findByRateIdOrderByValidFrom(rate.id);
        if (existing.size() >= MAX_SEASONS) throw limit();
        overlapping(existing, null, req.validFrom(), req.validTo()).ifPresent(o -> { throw overlap(o); });
        CategoryRateSeason s = new CategoryRateSeason();
        s.id = UUID.randomUUID();
        s.rateId = rate.id;
        s.organizationId = orgId;
        apply(s, trimName(req.name()), req.validFrom(), req.validTo(), req.dailyRate());
        return SeasonResponse.of(seasons.saveAndFlush(s));
    }

    @Transactional
    public SeasonResponse update(UUID userId, UUID orgId, UUID rateId, UUID seasonId, SeasonRequest req) {
        auth.requireFleetManager(userId, orgId);
        lockOwn(orgId, List.of(rateId));
        CategoryRateSeason s = ownSeason(rateId, seasonId);
        checkRange(req.validFrom(), req.validTo());
        overlapping(seasons.findByRateIdOrderByValidFrom(rateId), s.id, req.validFrom(), req.validTo())
                .ifPresent(o -> { throw overlap(o); });
        apply(s, trimName(req.name()), req.validFrom(), req.validTo(), req.dailyRate());
        return SeasonResponse.of(seasons.saveAndFlush(s));
    }

    @Transactional
    public void delete(UUID userId, UUID orgId, UUID rateId, UUID seasonId) {
        auth.requireFleetManager(userId, orgId);
        ownRate(orgId, rateId);
        seasons.delete(ownSeason(rateId, seasonId));
    }

    /** Preview answers the new price and the conflicts per rate and stores nothing; applying is all or nothing. */
    @Transactional
    public BulkSeasonResponse bulk(UUID userId, UUID orgId, BulkSeasonRequest req) {
        auth.requireFleetManager(userId, orgId);
        checkRange(req.validFrom(), req.validTo());
        int rounding = req.rounding() == null ? 1 : req.rounding();
        if (!ROUNDINGS.contains(rounding)) {
            throw new BusinessRuleException("INVALID_ROUNDING", "Rounding must be 1, 5, 10 or 50");
        }
        if (req.action() == BulkAction.PERCENT
                && (req.value().compareTo(MIN_PERCENT) < 0 || req.value().compareTo(MAX_PERCENT) > 0)) {
            throw new BusinessRuleException("INVALID_PERCENT", "Percent must be between -90 and 300");
        }
        if (req.action() == BulkAction.PRICE && req.value().signum() <= 0) {
            throw new BusinessRuleException("INVALID_PRICE", "Daily price must be greater than zero");
        }
        List<UUID> scope = scope(orgId, req);
        List<CategoryRate> locked = req.preview()
                ? rates.findAllById(scope).stream().sorted(Comparator.comparing(r -> r.id)).toList()
                : lockOwn(orgId, scope);
        Map<UUID, List<CategoryRateSeason>> byRate = new HashMap<>();
        for (CategoryRateSeason s : seasons.findByRateIdInOrderByValidFrom(scope)) {
            byRate.computeIfAbsent(s.rateId, k -> new ArrayList<>()).add(s);
        }
        String name = trimName(req.name());
        List<BulkSeasonItem> items = new ArrayList<>();
        boolean conflict = false;
        for (CategoryRate r : locked) {
            List<CategoryRateSeason> existing = byRate.getOrDefault(r.id, List.of());
            BigDecimal price = newPrice(r.dailyRate, req.action(), req.value(), rounding);
            Optional<CategoryRateSeason> o = overlapping(existing, null, req.validFrom(), req.validTo());
            String code = o.isPresent() ? "OVERLAP" : existing.size() >= MAX_SEASONS ? "LIMIT" : null;
            conflict |= code != null;
            items.add(new BulkSeasonItem(r.id, r.branchId, r.category, r.transmission, r.currency, r.dailyRate, price,
                    code, o.map(SeasonResponse::of).orElse(null)));
        }
        if (req.preview()) return new BulkSeasonResponse(false, items);
        if (conflict) {
            BulkSeasonItem first = items.stream().filter(i -> i.conflict() != null).findFirst().orElseThrow();
            if ("LIMIT".equals(first.conflict())) throw limit();
            throw overlapOf(first.conflictingSeason());
        }
        for (CategoryRate r : locked) {
            CategoryRateSeason s = new CategoryRateSeason();
            s.id = UUID.randomUUID();
            s.rateId = r.id;
            s.organizationId = orgId;
            BigDecimal price = items.stream().filter(i -> i.rateId().equals(r.id)).findFirst().orElseThrow().newDailyRate();
            apply(s, name, req.validFrom(), req.validTo(), price);
            seasons.save(s);
        }
        seasons.flush();
        return new BulkSeasonResponse(true, items);
    }

    /** Rounded to the nearest multiple of {@code rounding} (HALF_UP), never below one rounding step. */
    static BigDecimal newPrice(BigDecimal current, BulkAction action, BigDecimal value, int rounding) {
        if (action == BulkAction.PRICE) return value.setScale(2, RoundingMode.HALF_UP);
        BigDecimal raw = current.multiply(BigDecimal.valueOf(100).add(value)).divide(BigDecimal.valueOf(100), 4, RoundingMode.HALF_UP);
        BigDecimal step = BigDecimal.valueOf(rounding);
        BigDecimal rounded = raw.divide(step, 0, RoundingMode.HALF_UP).multiply(step);
        return rounded.max(step).setScale(2, RoundingMode.HALF_UP);
    }

    private List<UUID> scope(UUID orgId, BulkSeasonRequest req) {
        boolean byIds = req.rateIds() != null && !req.rateIds().isEmpty();
        boolean all = Boolean.TRUE.equals(req.allRates());
        int given = (byIds ? 1 : 0) + (req.branchId() != null ? 1 : 0) + (all ? 1 : 0);
        if (given != 1) {
            throw new BusinessRuleException("INVALID_SCOPE", "Give exactly one of rateIds, branchId or allRates");
        }
        List<CategoryRate> own = rates.findByOrganizationId(orgId);
        List<UUID> ids;
        if (byIds) {
            Set<UUID> mine = new HashSet<>(own.stream().map(r -> r.id).toList());
            for (UUID id : req.rateIds()) {
                if (!mine.contains(id)) throw new ResourceNotFoundException("Rate not found: " + id);
            }
            ids = new ArrayList<>(new LinkedHashSet<>(req.rateIds()));
        } else if (req.branchId() != null) {
            ids = own.stream().filter(r -> r.branchId.equals(req.branchId())).map(r -> r.id).toList();
        } else {
            ids = own.stream().map(r -> r.id).toList();
        }
        if (ids.isEmpty()) throw new BusinessRuleException("NO_RATE", "There is no rate in this scope");
        return ids;
    }

    private void checkRange(LocalDate from, LocalDate to) {
        if (to.isBefore(from)) {
            throw new BusinessRuleException("INVALID_SEASON_RANGE", "validTo must not be before validFrom");
        }
        if (to.isBefore(today())) {
            throw new BusinessRuleException("SEASON_IN_PAST", "The season must not end in the past");
        }
    }

    private static Optional<CategoryRateSeason> overlapping(List<CategoryRateSeason> existing, UUID self,
                                                            LocalDate from, LocalDate to) {
        return existing.stream().filter(s -> !s.id.equals(self))
                .filter(s -> !s.validFrom.isAfter(to) && !from.isAfter(s.validTo)).findFirst();
    }

    private static BusinessRuleException overlap(CategoryRateSeason o) {
        return overlapOf(SeasonResponse.of(o));
    }

    private static BusinessRuleException overlapOf(SeasonResponse o) {
        String label = o.name() == null ? "" : o.name() + " ";
        return new BusinessRuleException("SEASON_OVERLAP",
                "Overlaps season " + label + o.validFrom() + " to " + o.validTo());
    }

    private static BusinessRuleException limit() {
        return new BusinessRuleException("SEASON_LIMIT", "A rate has at most " + MAX_SEASONS + " seasons");
    }

    private static String trimName(String name) {
        if (name == null || name.isBlank()) return null;
        return name.strip();
    }

    private static void apply(CategoryRateSeason s, String name, LocalDate from, LocalDate to, BigDecimal rate) {
        s.name = name;
        s.validFrom = from;
        s.validTo = to;
        s.dailyRate = rate.setScale(2, RoundingMode.HALF_UP);
    }

    private CategoryRate ownRate(UUID orgId, UUID rateId) {
        return rates.findById(rateId).filter(r -> r.organizationId.equals(orgId))
                .orElseThrow(() -> new ResourceNotFoundException("Rate not found: " + rateId));
    }

    private List<CategoryRate> lockOwn(UUID orgId, List<UUID> ids) {
        List<CategoryRate> locked = rates.lockByIds(ids);
        if (locked.size() != new HashSet<>(ids).size() || locked.stream().anyMatch(r -> !r.organizationId.equals(orgId))) {
            throw new ResourceNotFoundException("Rate not found");
        }
        return locked;
    }

    private CategoryRateSeason ownSeason(UUID rateId, UUID seasonId) {
        return seasons.findById(seasonId).filter(s -> s.rateId.equals(rateId))
                .orElseThrow(() -> new ResourceNotFoundException("Season not found: " + seasonId));
    }
}
