package com.waylo.hotelservice.bulkprice;

import com.waylo.hotelservice.bulkprice.BulkPriceDtos.BulkPriceOperationResponse;
import com.waylo.hotelservice.bulkprice.BulkPriceDtos.BulkPricePreview;
import com.waylo.hotelservice.bulkprice.BulkPriceDtos.BulkPriceRequest;
import com.waylo.hotelservice.bulkprice.BulkPriceDtos.ChangedNight;
import com.waylo.hotelservice.bulkprice.BulkPriceDtos.Warning;
import com.waylo.hotelservice.bulkprice.BulkPriceMath.Action;
import com.waylo.hotelservice.domain.DailyRate;
import com.waylo.hotelservice.domain.Hotel;
import com.waylo.hotelservice.domain.RowSource;
import com.waylo.hotelservice.exception.BusinessRuleException;
import com.waylo.hotelservice.exception.ConflictException;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.repository.HotelRepository;
import com.waylo.hotelservice.security.HotelAccessGuard;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;

/**
 * "Toplu fiyat" (D123 4.2): one price change over several hotels of an organization. Only nights that already have a
 * price are changed (nothing is created). Every changed row is stored with its old amount and its version after the
 * change; undo restores the whole operation only while no row was changed again since, otherwise it names the nights.
 */
@Service
public class BulkPriceService {

    static final int MAX_DAYS = 366;
    static final int MAX_ROWS = 20_000;
    private static final UUID NONE = new UUID(0, 0);
    private static final BigDecimal BIG_CHANGE = new BigDecimal("0.5");

    private final BulkRateRepository rates;
    private final BulkPriceOperationRepository operations;
    private final BulkPriceChangeRepository changes;
    private final HotelRepository hotels;
    private final HotelAccessGuard guard;
    private final Clock clock;

    public BulkPriceService(BulkRateRepository rates, BulkPriceOperationRepository operations, BulkPriceChangeRepository changes,
                            HotelRepository hotels, HotelAccessGuard guard, Clock clock) {
        this.rates = rates;
        this.operations = operations;
        this.changes = changes;
        this.hotels = hotels;
        this.guard = guard;
        this.clock = clock;
    }

    /** Permission per hotel: each hotel must belong to the organization and allow ROOM_MANAGE for the user. */
    public void authorize(UUID userId, UUID organizationId, List<UUID> hotelIds) {
        for (UUID hotelId : new LinkedHashSet<>(hotelIds)) {
            Hotel hotel = hotels.findById(hotelId).orElseThrow(() -> new ResourceNotFoundException("Hotel", "id", hotelId));
            if (!organizationId.equals(hotel.getOrganizationId())) {
                throw new ResourceNotFoundException("Hotel", "id", hotelId);
            }
            guard.requireRoomManage(userId, hotelId);
        }
    }

    @Transactional(readOnly = true)
    public BulkPricePreview preview(BulkPriceRequest req) {
        Scope s = scope(req);
        List<DailyRate> rows = filter(rates.scope(s.hotels, req.from(), req.to(), s.allRoomTypes, s.roomTypes, s.allPlans, s.plans), s);
        return previewOf(rows, s);
    }

    @Transactional
    public BulkPriceOperationResponse apply(UUID organizationId, UUID userId, BulkPriceRequest req) {
        Scope s = scope(req);
        List<DailyRate> rows = filter(rates.lockScope(s.hotels, req.from(), req.to(), s.allRoomTypes, s.roomTypes, s.allPlans, s.plans), s);
        BulkPricePreview p = previewOf(rows, s);
        if (!p.applicable()) {
            String why = p.warnings().stream().filter(w -> BLOCKING.contains(w.code())).map(Warning::message).findFirst()
                    .orElse("Nothing to change");
            throw new BusinessRuleException("BULK_PRICE_NOT_APPLICABLE", why);
        }
        UUID opId = UUID.randomUUID();
        List<DailyRate> touched = new ArrayList<>();
        List<BulkPriceChange> stored = new ArrayList<>();
        for (DailyRate r : rows) {
            BigDecimal next = BulkPriceMath.apply(s.action, s.value, s.rounding, r.getAmount());
            if (next.compareTo(r.getAmount()) == 0) {
                continue;
            }
            BulkPriceChange c = new BulkPriceChange();
            c.setId(UUID.randomUUID());
            c.setOperationId(opId);
            c.setHotelId(r.getHotelId());
            c.setDailyRateId(r.getId());
            c.setRoomTypeId(r.getRoomTypeId());
            c.setRatePlanId(r.getRatePlanId());
            c.setStayDate(r.getStayDate());
            c.setOccupancy(r.getOccupancy());
            c.setOldAmount(r.getAmount());
            c.setNewAmount(next);
            c.setOldSource(r.getSource().name());
            stored.add(c);
            r.setAmount(next);
            r.setSource(RowSource.MANUAL); // the automation must not overwrite a price the hotel set on purpose
            touched.add(r);
        }
        rates.saveAllAndFlush(touched);
        Map<UUID, Long> versionById = new HashMap<>();
        for (DailyRate r : touched) {
            versionById.put(r.getId(), r.getVersion());
        }
        for (BulkPriceChange c : stored) {
            c.setVersionAfter(versionById.get(c.getDailyRateId()));
        }

        BulkPriceOperation op = new BulkPriceOperation();
        op.setId(opId);
        op.setOrganizationId(organizationId);
        op.setActorUserId(userId);
        op.setAction(s.action.name());
        op.setValue(s.value);
        op.setRounding(s.rounding);
        op.setDateFrom(req.from());
        op.setDateTo(req.to());
        op.setWeekdays(String.join(",", s.weekdays.stream().map(String::valueOf).toList()));
        op.setHotelIds(String.join(",", s.hotels.stream().map(UUID::toString).toList()));
        op.setChangedRows(stored.size());
        op.setCreatedAt(Instant.now(clock));
        operations.saveAndFlush(op);
        changes.saveAll(stored);
        return toResponse(op);
    }

    @Transactional(readOnly = true)
    public List<BulkPriceOperationResponse> list(UUID organizationId) {
        return operations.findTop20ByOrganizationIdOrderByCreatedAtDesc(organizationId).stream().map(BulkPriceService::toResponse).toList();
    }

    /** Hotels touched by an operation, for the permission check before undo. */
    @Transactional(readOnly = true)
    public List<UUID> hotelsOf(UUID organizationId, UUID operationId) {
        BulkPriceOperation op = operations.findById(operationId)
                .filter(o -> o.getOrganizationId().equals(organizationId))
                .orElseThrow(() -> new ResourceNotFoundException("BulkPriceOperation", "id", operationId));
        return hotelIds(op);
    }

    @Transactional
    public BulkPriceOperationResponse undo(UUID organizationId, UUID userId, UUID operationId) {
        BulkPriceOperation op = operations.lock(operationId, organizationId)
                .orElseThrow(() -> new ResourceNotFoundException("BulkPriceOperation", "id", operationId));
        if (op.getUndoneAt() != null) {
            throw new ConflictException("BULK_PRICE_ALREADY_UNDONE", "This bulk price change was already undone");
        }
        List<BulkPriceChange> list = changes.findByOperationIdOrderByStayDate(operationId);
        Map<UUID, DailyRate> current = new HashMap<>();
        if (!list.isEmpty()) {
            for (DailyRate r : rates.lockByIds(list.stream().map(BulkPriceChange::getDailyRateId).toList())) {
                current.put(r.getId(), r);
            }
        }
        Set<ChangedNight> conflicts = new LinkedHashSet<>();
        for (BulkPriceChange c : list) {
            DailyRate r = current.get(c.getDailyRateId());
            if (r == null || r.getVersion() == null || r.getVersion() != c.getVersionAfter()) {
                conflicts.add(new ChangedNight(c.getHotelId(), c.getRoomTypeId(), c.getRatePlanId(), c.getStayDate()));
            }
        }
        if (!conflicts.isEmpty()) {
            throw new BulkUndoConflictException(new ArrayList<>(conflicts));
        }
        List<DailyRate> touched = new ArrayList<>();
        for (BulkPriceChange c : list) {
            DailyRate r = current.get(c.getDailyRateId());
            r.setAmount(c.getOldAmount());
            r.setSource(RowSource.valueOf(c.getOldSource()));
            touched.add(r);
        }
        rates.saveAllAndFlush(touched);
        op.setUndoneAt(Instant.now(clock));
        op.setUndoneBy(userId);
        operations.save(op);
        return toResponse(op);
    }

    // ---- internals ----

    private static final Set<String> BLOCKING = Set.of("NO_PRICES", "BELOW_ONE", "TOO_HIGH", "TOO_MANY", "NO_CHANGE");

    private record Scope(List<UUID> hotels, boolean allRoomTypes, List<UUID> roomTypes, boolean allPlans, List<UUID> plans,
                         Set<Integer> weekdays, Action action, BigDecimal value, int rounding, LocalDate from, LocalDate to) {}

    private Scope scope(BulkPriceRequest req) {
        int rounding = req.rounding() == null ? 0 : req.rounding();
        String invalid = BulkPriceMath.validate(req.action(), req.value(), rounding);
        if (invalid != null) {
            throw new IllegalArgumentException(invalid);
        }
        LocalDate today = LocalDate.now(clock);
        if (req.to().isBefore(req.from())) {
            throw new IllegalArgumentException("'to' must not be before 'from'");
        }
        if (req.from().isBefore(today)) {
            throw new IllegalArgumentException("'from' must not be in the past");
        }
        if (ChronoUnit.DAYS.between(req.from(), req.to()) + 1 > MAX_DAYS) {
            throw new IllegalArgumentException("At most " + MAX_DAYS + " days");
        }
        Set<Integer> weekdays = new TreeSet<>(req.weekdays());
        if (weekdays.stream().anyMatch(d -> d == null || d < 1 || d > 7)) {
            throw new IllegalArgumentException("weekdays must be 1 (Monday) to 7 (Sunday)");
        }
        List<UUID> roomTypes = req.roomTypeIds() == null ? List.of() : req.roomTypeIds();
        List<UUID> plans = req.ratePlanIds() == null ? List.of() : req.ratePlanIds();
        return new Scope(List.copyOf(new LinkedHashSet<>(req.hotelIds())),
                roomTypes.isEmpty(), roomTypes.isEmpty() ? List.of(NONE) : roomTypes,
                plans.isEmpty(), plans.isEmpty() ? List.of(NONE) : plans,
                weekdays, req.action(), req.value(), rounding, req.from(), req.to());
    }

    private static List<DailyRate> filter(List<DailyRate> rows, Scope s) {
        return rows.stream().filter(r -> s.weekdays.contains(r.getStayDate().getDayOfWeek().getValue())).toList();
    }

    private static BulkPricePreview previewOf(List<DailyRate> rows, Scope s) {
        List<Warning> warnings = new ArrayList<>();
        Set<String> nights = new HashSet<>();
        Set<String> currencies = new TreeSet<>();
        BigDecimal oldMin = null, oldMax = null, newMin = null, newMax = null;
        int unchanged = 0, big = 0;
        boolean belowOne = false, tooHigh = false;
        for (DailyRate r : rows) {
            BigDecimal next = BulkPriceMath.apply(s.action, s.value, s.rounding, r.getAmount());
            nights.add(r.getHotelId() + "|" + r.getRoomTypeId() + "|" + r.getStayDate());
            currencies.add(r.getCurrency());
            oldMin = oldMin == null || r.getAmount().compareTo(oldMin) < 0 ? r.getAmount() : oldMin;
            oldMax = oldMax == null || r.getAmount().compareTo(oldMax) > 0 ? r.getAmount() : oldMax;
            newMin = newMin == null || next.compareTo(newMin) < 0 ? next : newMin;
            newMax = newMax == null || next.compareTo(newMax) > 0 ? next : newMax;
            if (next.compareTo(r.getAmount()) == 0) unchanged++;
            if (next.compareTo(BigDecimal.ONE) < 0) belowOne = true;
            if (next.compareTo(BulkPriceMath.MAX_AMOUNT) > 0) tooHigh = true;
            if (next.subtract(r.getAmount()).abs().compareTo(r.getAmount().multiply(BIG_CHANGE)) > 0) big++;
        }
        if (rows.isEmpty()) warnings.add(new Warning("NO_PRICES", "No priced nights in this selection"));
        if (rows.size() > MAX_ROWS) warnings.add(new Warning("TOO_MANY", "More than " + MAX_ROWS + " prices, choose a smaller range"));
        if (belowOne) warnings.add(new Warning("BELOW_ONE", "Some new prices would be below 1"));
        if (tooHigh) warnings.add(new Warning("TOO_HIGH", "Some new prices would be above " + BulkPriceMath.MAX_AMOUNT));
        if (!rows.isEmpty() && unchanged == rows.size()) warnings.add(new Warning("NO_CHANGE", "No price would change"));
        if (big > 0) warnings.add(new Warning("BIG_CHANGE", big + " prices change by more than 50%"));
        if (currencies.size() > 1 && (s.action == Action.SET || s.action == Action.AMOUNT_UP || s.action == Action.AMOUNT_DOWN)) {
            warnings.add(new Warning("MIXED_CURRENCY", "The hotels use different currencies: " + String.join(", ", currencies)));
        }
        boolean applicable = warnings.stream().noneMatch(w -> BLOCKING.contains(w.code()));
        return new BulkPricePreview(nights.size(), rows.size(), unchanged, oldMin, oldMax, newMin, newMax,
                List.copyOf(currencies), warnings, applicable);
    }

    private static List<UUID> hotelIds(BulkPriceOperation op) {
        return Arrays.stream(op.getHotelIds().split(",")).filter(x -> !x.isBlank()).map(UUID::fromString).toList();
    }

    static BulkPriceOperationResponse toResponse(BulkPriceOperation op) {
        List<Integer> days = Arrays.stream(op.getWeekdays().split(",")).filter(x -> !x.isBlank()).map(Integer::valueOf).toList();
        return new BulkPriceOperationResponse(op.getId(), op.getActorUserId(), op.getAction(), op.getValue(), op.getRounding(),
                op.getDateFrom(), op.getDateTo(), days, hotelIds(op), op.getChangedRows(), op.getCreatedAt(), op.getUndoneAt());
    }
}
