package com.waylo.hotelservice.quickroom;

import com.waylo.hotelservice.domain.CancellationPolicy;
import com.waylo.hotelservice.domain.MealPlan;
import com.waylo.hotelservice.dto.HotelCurrencyResponse;
import com.waylo.hotelservice.dto.InventoryUpdateItem;
import com.waylo.hotelservice.dto.InventoryUpdateRequest;
import com.waylo.hotelservice.dto.RatePlanCreateRequest;
import com.waylo.hotelservice.dto.RatePlanResponse;
import com.waylo.hotelservice.dto.RateUpdateItem;
import com.waylo.hotelservice.dto.RateUpdateRequest;
import com.waylo.hotelservice.dto.RoomTypeCreateRequest;
import com.waylo.hotelservice.dto.RoomTypeResponse;
import com.waylo.hotelservice.quickroom.QuickRoomDtos.QuickRoomRequest;
import com.waylo.hotelservice.quickroom.QuickRoomDtos.QuickRoomResponse;
import com.waylo.hotelservice.repository.HotelRoomTypeRepository;
import com.waylo.hotelservice.repository.RatePlanRepository;
import com.waylo.hotelservice.service.InventoryService;
import com.waylo.hotelservice.service.RatePlanService;
import com.waylo.hotelservice.service.RateService;
import com.waylo.hotelservice.service.RoomTypeService;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * D137: room type, one price plan and the next 365 nights (rooms and price) in one transaction, all or nothing. It goes
 * through the same services as the single endpoints, and every built request is validated with their bean constraints,
 * so the limits (room type and plan counts, occupancy, dates, 400 inventory and 500 rate rows per call) stay the same.
 */
@Service
public class QuickRoomService {

    static final int NIGHTS = 365;

    private final RoomTypeService roomTypes;
    private final RatePlanService ratePlans;
    private final InventoryService inventory;
    private final RateService rates;
    private final HotelRoomTypeRepository roomTypeRepository;
    private final RatePlanRepository ratePlanRepository;
    private final Validator validator;
    private final Clock clock;

    public QuickRoomService(RoomTypeService roomTypes, RatePlanService ratePlans, InventoryService inventory, RateService rates,
                            HotelRoomTypeRepository roomTypeRepository, RatePlanRepository ratePlanRepository,
                            Validator validator, Clock clock) {
        this.roomTypes = roomTypes;
        this.ratePlans = ratePlans;
        this.inventory = inventory;
        this.rates = rates;
        this.roomTypeRepository = roomTypeRepository;
        this.ratePlanRepository = ratePlanRepository;
        this.validator = validator;
        this.clock = clock;
    }

    @Transactional
    public QuickRoomResponse create(UUID hotelId, UUID userId, QuickRoomRequest req) {
        String name = req.name().trim();
        String roomCode = req.roomCode() != null ? req.roomCode()
                : CodeFromName.unique(CodeFromName.base(name, "ODA"), c -> roomTypeRepository.existsByHotelIdAndCode(hotelId, c));
        RoomTypeCreateRequest rt = new RoomTypeCreateRequest(roomCode, name, null, req.persons(), 0, req.persons(), null);
        check(rt);
        RoomTypeResponse room = roomTypes.create(hotelId, rt);

        String planName = name + (req.breakfastIncluded() ? ", kahvaltı dahil" : ", sadece oda");
        String planCode = req.planCode() != null ? req.planCode()
                : CodeFromName.unique(CodeFromName.base(planName, "FIYAT"), c -> ratePlanRepository.existsByHotelIdAndCode(hotelId, c));
        boolean free = req.freeCancellationDaysBefore() != null;
        RatePlanCreateRequest rp = new RatePlanCreateRequest(planCode, planName, null,
                req.breakfastIncluded() ? MealPlan.BREAKFAST : MealPlan.ROOM_ONLY,
                free ? CancellationPolicy.FREE_CANCELLATION : CancellationPolicy.NON_REFUNDABLE,
                free ? req.freeCancellationDaysBefore() : null);
        check(rp);
        RatePlanResponse plan = ratePlans.create(hotelId, rp);

        HotelCurrencyResponse cur = rates.getHotelCurrency(hotelId);
        String currency = cur == null || cur.currency() == null ? "TRY" : cur.currency();
        LocalDate from = LocalDate.now(clock);
        List<InventoryUpdateItem> nights = new ArrayList<>(NIGHTS);
        List<RateUpdateItem> prices = new ArrayList<>(NIGHTS);
        for (int i = 0; i < NIGHTS; i++) {
            LocalDate d = from.plusDays(i);
            nights.add(new InventoryUpdateItem(room.id(), d, req.rooms(), null, null, null));
            prices.add(new RateUpdateItem(room.id(), plan.id(), d, req.persons(), req.nightPrice(), currency, null));
        }
        InventoryUpdateRequest inv = new InventoryUpdateRequest("Oda ekle (D137)", nights);
        check(inv);
        inventory.updateInventory(hotelId, userId, inv);
        RateUpdateRequest rr = new RateUpdateRequest(prices);
        check(rr);
        rates.updateRates(hotelId, rr);
        return new QuickRoomResponse(room.id(), roomCode, plan.id(), planCode, currency, from, from.plusDays(NIGHTS - 1), NIGHTS);
    }

    private <T> void check(T request) {
        Set<ConstraintViolation<T>> v = validator.validate(request);
        if (!v.isEmpty()) {
            throw new IllegalArgumentException(v.stream().map(x -> x.getPropertyPath() + " " + x.getMessage())
                    .sorted().collect(Collectors.joining("; ")));
        }
    }
}
