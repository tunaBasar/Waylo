package com.waylo.hotelservice.ownsale;

import com.waylo.hotelservice.domain.DailyInventory;
import com.waylo.hotelservice.exception.BusinessRuleException;
import com.waylo.hotelservice.exception.ConflictException;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.ownsale.OwnSaleDtos.OwnSaleRequest;
import com.waylo.hotelservice.ownsale.OwnSaleDtos.OwnSaleResponse;
import com.waylo.hotelservice.repository.DailyInventoryRepository;
import com.waylo.hotelservice.repository.HotelRoomTypeRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Rooms sold by the hotel itself. Create and take back are atomic over all nights: the nights are locked with the
 * same pessimistic lock and order as a customer hold (lockNightsForHold), so on the last room exactly one wins.
 */
@Service
public class OwnSaleService {

    static final int MAX_NIGHTS = 60;

    private final OwnSaleRepository ownSaleRepository;
    private final DailyInventoryRepository inventoryRepository;
    private final HotelRoomTypeRepository roomTypeRepository;
    private final Clock clock;

    public OwnSaleService(OwnSaleRepository ownSaleRepository,
                          DailyInventoryRepository inventoryRepository,
                          HotelRoomTypeRepository roomTypeRepository,
                          Clock clock) {
        this.ownSaleRepository = ownSaleRepository;
        this.inventoryRepository = inventoryRepository;
        this.roomTypeRepository = roomTypeRepository;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<OwnSaleResponse> list(UUID hotelId, LocalDate from, LocalDate to) {
        if (from == null || to == null || from.isAfter(to) || ChronoUnit.DAYS.between(from, to) > 366) {
            throw new IllegalArgumentException("'from' and 'to' are required, from <= to, at most 366 days");
        }
        return ownSaleRepository.findOverlapping(hotelId, from, to).stream().map(OwnSaleResponse::of).toList();
    }

    @Transactional
    public OwnSaleResponse create(UUID hotelId, UUID userId, OwnSaleRequest req) {
        LocalDate today = LocalDate.now(clock);
        if (!req.checkOut().isAfter(req.checkIn())) {
            throw new IllegalArgumentException("checkOut must be after checkIn");
        }
        long nights = ChronoUnit.DAYS.between(req.checkIn(), req.checkOut());
        if (nights > MAX_NIGHTS) {
            throw new IllegalArgumentException("At most " + MAX_NIGHTS + " nights per own sale");
        }
        if (req.checkIn().isBefore(today.minusDays(1))) {
            throw new BusinessRuleException("STAY_DATE_OUT_OF_RANGE", "checkIn must not be in the past");
        }
        roomTypeRepository.findByIdAndHotelId(req.roomTypeId(), hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("RoomType", "id", req.roomTypeId()));

        int rooms = req.rooms();
        Map<LocalDate, DailyInventory> byDate = lockNights(hotelId, req.roomTypeId(), req.checkIn(), req.checkOut());
        for (LocalDate d = req.checkIn(); d.isBefore(req.checkOut()); d = d.plusDays(1)) {
            DailyInventory inv = byDate.get(d);
            if (inv == null || inv.getAvailable() < rooms) {
                throw new BusinessRuleException("OWN_SALE_NO_ROOM",
                        "Not enough free rooms on " + d + " (free: " + (inv == null ? 0 : Math.max(0, inv.getAvailable())) + ")");
            }
        }

        OwnSale sale = new OwnSale();
        sale.setId(UUID.randomUUID());
        sale.setHotelId(hotelId);
        sale.setRoomTypeId(req.roomTypeId());
        sale.setCheckIn(req.checkIn());
        sale.setCheckOut(req.checkOut());
        sale.setRooms(rooms);
        sale.setGuestName(blankToNull(req.guestName()));
        sale.setNote(blankToNull(req.note()));
        sale.setGuestPhone(blankToNull(req.guestPhone()));
        sale.setPersons(req.persons());
        sale.setSource(blankToNull(req.source()));
        sale.setCreatedBy(userId);
        sale.setCreatedAt(Instant.now(clock));
        ownSaleRepository.save(sale);

        for (DailyInventory inv : byDate.values()) {
            inv.setOwnSold(inv.getOwnSold() + rooms);
        }
        inventoryRepository.saveAllAndFlush(byDate.values());
        return OwnSaleResponse.of(sale);
    }

    /** D133: correct the guest details of an active own sale; the rooms stay booked as they are. */
    @Transactional
    public OwnSaleResponse update(UUID hotelId, UUID saleId, OwnSaleDtos.OwnSaleUpdateRequest req) {
        OwnSale sale = ownSaleRepository.findById(saleId).filter(s -> s.getHotelId().equals(hotelId))
                .orElseThrow(() -> new ResourceNotFoundException("OwnSale", "id", saleId));
        if (sale.getCancelledAt() != null) throw new BusinessRuleException("OWN_SALE_CANCELLED", "The own sale was taken back");
        sale.setGuestName(blankToNull(req.guestName()));
        sale.setNote(blankToNull(req.note()));
        sale.setGuestPhone(blankToNull(req.guestPhone()));
        sale.setPersons(req.persons());
        sale.setSource(blankToNull(req.source()));
        sale.setUpdatedAt(Instant.now(clock));
        ownSaleRepository.save(sale);
        return OwnSaleResponse.of(sale);
    }

    /** Take back: frees the rooms on every night again. Idempotent refusal if already taken back. */
    @Transactional
    public OwnSaleResponse cancel(UUID hotelId, UUID userId, UUID saleId) {
        // the sale row lock makes two concurrent take backs serial, the second one sees cancelled_at
        OwnSale sale = ownSaleRepository.lockByIdAndHotelId(saleId, hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("OwnSale", "id", saleId));
        if (sale.getCancelledAt() != null) {
            throw new ConflictException("OWN_SALE_ALREADY_CANCELLED", "This own sale was already taken back");
        }
        Map<LocalDate, DailyInventory> byDate = lockNights(hotelId, sale.getRoomTypeId(), sale.getCheckIn(), sale.getCheckOut());
        for (DailyInventory inv : byDate.values()) {
            if (inv.getOwnSold() < sale.getRooms()) {
                throw new IllegalStateException("own_sold " + inv.getOwnSold() + " < rooms " + sale.getRooms()
                        + " on " + inv.getStayDate());
            }
            inv.setOwnSold(inv.getOwnSold() - sale.getRooms());
        }
        sale.setCancelledAt(Instant.now(clock));
        sale.setCancelledBy(userId);
        ownSaleRepository.save(sale);
        inventoryRepository.saveAllAndFlush(byDate.values());
        return OwnSaleResponse.of(sale);
    }

    private Map<LocalDate, DailyInventory> lockNights(UUID hotelId, UUID roomTypeId, LocalDate checkIn, LocalDate checkOut) {
        Map<LocalDate, DailyInventory> byDate = new HashMap<>();
        for (DailyInventory inv : inventoryRepository.lockNightsForHold(hotelId, roomTypeId, checkIn, checkOut.minusDays(1))) {
            byDate.put(inv.getStayDate(), inv);
        }
        return byDate;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
