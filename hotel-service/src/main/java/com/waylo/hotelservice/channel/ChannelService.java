package com.waylo.hotelservice.channel;

import com.waylo.hotelservice.channel.ChannelDtos.AvailabilityItem;
import com.waylo.hotelservice.channel.ChannelDtos.AvailabilityView;
import com.waylo.hotelservice.channel.ChannelDtos.HotelView;
import com.waylo.hotelservice.channel.ChannelDtos.RateItem;
import com.waylo.hotelservice.channel.ChannelDtos.RatePlanView;
import com.waylo.hotelservice.channel.ChannelDtos.RateView;
import com.waylo.hotelservice.channel.ChannelDtos.ReservationView;
import com.waylo.hotelservice.channel.ChannelDtos.RoomTypeView;
import com.waylo.hotelservice.channel.ChannelKeyService.Principal;
import com.waylo.hotelservice.domain.Hotel;
import com.waylo.hotelservice.dto.DailyInventoryResponse;
import com.waylo.hotelservice.dto.InventoryUpdateItem;
import com.waylo.hotelservice.dto.InventoryUpdateRequest;
import com.waylo.hotelservice.dto.RateUpdateItem;
import com.waylo.hotelservice.dto.RateUpdateRequest;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.repository.HotelRepository;
import com.waylo.hotelservice.repository.HotelRoomTypeRepository;
import com.waylo.hotelservice.repository.RatePlanRepository;
import com.waylo.hotelservice.service.InventoryService;
import com.waylo.hotelservice.service.RateService;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

/**
 * What a channel key may do (D123 4.4). Every call runs after {@link ChannelKeyService#authenticate}, i.e. in RLS
 * partner mode of the key's organization, and checks again that the hotel belongs to that organization.
 * Writes go through the same services as the partner panel, so the same rules apply (never below what is sold).
 */
@Service
public class ChannelService {

    static final int PAGE = 100;
    static final int MAX_RANGE_DAYS = 366;

    private final HotelRepository hotels;
    private final HotelRoomTypeRepository roomTypes;
    private final RatePlanRepository ratePlans;
    private final InventoryService inventory;
    private final RateService rates;
    private final EntityManager em;

    public ChannelService(HotelRepository hotels, HotelRoomTypeRepository roomTypes, RatePlanRepository ratePlans,
                          InventoryService inventory, RateService rates, EntityManager em) {
        this.hotels = hotels;
        this.roomTypes = roomTypes;
        this.ratePlans = ratePlans;
        this.inventory = inventory;
        this.rates = rates;
        this.em = em;
    }

    public static void require(Principal p, ChannelPermission permission) {
        if (!p.permissions().contains(permission)) {
            throw new ChannelAuthException("PERMISSION_DENIED", "This key does not have the " + permission + " permission", true);
        }
    }

    @Transactional(readOnly = true)
    public List<HotelView> hotels(Principal p) {
        List<HotelView> out = new ArrayList<>();
        for (Hotel h : hotels.findByOrganizationId(p.organizationId())) {
            out.add(new HotelView(h.getId(), h.getName(), h.getCity(),
                    roomTypes.findByHotelIdOrderByNameAsc(h.getId()).stream()
                            .map(r -> new RoomTypeView(r.getId(), r.getCode(), r.getName(), r.getMaxOccupancy())).toList(),
                    ratePlans.findByHotelIdOrderByNameAsc(h.getId()).stream()
                            .map(r -> new RatePlanView(r.getId(), r.getCode(), r.getName())).toList()));
        }
        return out;
    }

    /** 404 for a hotel of another organization: the key must not even learn that it exists. */
    public void ownHotel(Principal p, UUID hotelId) {
        boolean own = hotels.findById(hotelId).map(h -> p.organizationId().equals(h.getOrganizationId())).orElse(false);
        if (!own) {
            throw new ResourceNotFoundException("Hotel", "id", hotelId);
        }
    }

    public List<AvailabilityView> availability(Principal p, UUID hotelId, LocalDate from, LocalDate to) {
        range(from, to);
        ownHotel(p, hotelId);
        return inventory.getInventory(hotelId, from, to, null).stream().map(ChannelService::view).toList();
    }

    public List<AvailabilityView> updateAvailability(Principal p, UUID hotelId, List<AvailabilityItem> items) {
        ownHotel(p, hotelId);
        List<InventoryUpdateItem> list = items.stream()
                .map(i -> new InventoryUpdateItem(i.roomTypeId(), i.date(), i.allotment(), i.outOfService(), i.stopSell(), null)).toList();
        // actor = the key id (no person behind a channel call)
        return inventory.updateInventory(hotelId, p.keyId(), new InventoryUpdateRequest("Channel API", list))
                .stream().map(ChannelService::view).toList();
    }

    public List<RateView> rates(Principal p, UUID hotelId, LocalDate from, LocalDate to) {
        range(from, to);
        ownHotel(p, hotelId);
        return rates.getRates(hotelId, from, to, null, null).stream()
                .map(r -> new RateView(r.roomTypeId(), r.ratePlanId(), r.stayDate(), r.occupancy(), r.amount(), r.currency())).toList();
    }

    public List<RateView> updateRates(Principal p, UUID hotelId, List<RateItem> items) {
        ownHotel(p, hotelId);
        List<RateUpdateItem> list = items.stream()
                .map(i -> new RateUpdateItem(i.roomTypeId(), i.ratePlanId(), i.date(), i.occupancy(), i.amount(), i.currency(), null)).toList();
        return rates.updateRates(hotelId, new RateUpdateRequest(list)).stream()
                .map(r -> new RateView(r.roomTypeId(), r.ratePlanId(), r.stayDate(), r.occupancy(), r.amount(), r.currency())).toList();
    }

    public record Page(List<ReservationView> items, String nextCursor) {}

    /**
     * Waylo reservations of the organization's hotels changed after {@code since} (confirmed or cancelled after
     * confirmation), oldest change first. Pass {@code nextCursor} back as {@code cursor} for the next page.
     */
    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public Page reservations(Principal p, Instant since, String cursor) {
        Instant afterTs = since;
        UUID afterId = new UUID(0, 0);
        if (cursor != null && !cursor.isBlank()) {
            String[] parts = decode(cursor);
            afterTs = Instant.parse(parts[0]);
            afterId = UUID.fromString(parts[1]);
        }
        if (afterTs == null) {
            throw new IllegalArgumentException("'since' or 'cursor' is required");
        }
        List<Object[]> rows = em.createNativeQuery(
                "SELECT h.id, h.hotel_id, h.room_type_id, h.rate_plan_id, h.check_in, h.check_out, h.rooms, h.status, "
                        + "h.total_amount, h.currency, h.confirmed_at, h.released_at, h.updated_at FROM hotel_holds h "
                        + "WHERE h.hotel_id IN (SELECT o.id FROM hotels o WHERE o.organization_id = ?1) "
                        + "AND h.confirmed_at IS NOT NULL AND h.status IN ('CONFIRMED', 'RELEASED') "
                        + "AND (h.updated_at > ?2 OR (h.updated_at = ?2 AND h.id > ?3)) "
                        + "ORDER BY h.updated_at, h.id LIMIT " + (PAGE + 1))
                .setParameter(1, p.organizationId())
                .setParameter(2, Timestamp.from(afterTs))
                .setParameter(3, afterId)
                .getResultList();
        List<ReservationView> items = new ArrayList<>();
        for (int i = 0; i < Math.min(rows.size(), PAGE); i++) {
            Object[] r = rows.get(i);
            boolean cancelled = "RELEASED".equals(r[7]);
            items.add(new ReservationView((UUID) r[0], (UUID) r[1], (UUID) r[2], (UUID) r[3], date(r[4]), date(r[5]),
                    ((Number) r[6]).intValue(), cancelled ? "CANCELLED" : "CONFIRMED", (BigDecimal) r[8], r[9].toString().trim(),
                    instant(r[10]), cancelled ? instant(r[11]) : null, instant(r[12])));
        }
        String next = null;
        if (rows.size() > PAGE) {
            ReservationView last = items.get(items.size() - 1);
            next = encode(last.updatedAt().toString() + "|" + last.id());
        }
        return new Page(items, next);
    }

    private static void range(LocalDate from, LocalDate to) {
        if (from == null || to == null || to.isBefore(from) || ChronoUnit.DAYS.between(from, to) + 1 > MAX_RANGE_DAYS) {
            throw new IllegalArgumentException("'from' and 'to' are required, from <= to, at most " + MAX_RANGE_DAYS + " days");
        }
    }

    private static AvailabilityView view(DailyInventoryResponse r) {
        return new AvailabilityView(r.roomTypeId(), r.stayDate(), r.allotment(), r.outOfService(),
                r.held() + r.confirmed() + r.ownSold(), Math.max(0, r.available()), r.stopSell());
    }

    private static LocalDate date(Object o) {
        return o instanceof java.sql.Date d ? d.toLocalDate() : (LocalDate) o;
    }

    private static Instant instant(Object o) {
        if (o == null) return null;
        if (o instanceof Timestamp t) return t.toInstant();
        if (o instanceof Instant i) return i;
        if (o instanceof java.time.LocalDateTime l) return Timestamp.valueOf(l).toInstant(); // same zone rule as Timestamp.from
        return Instant.parse(o.toString());
    }

    static String encode(String s) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(s.getBytes(StandardCharsets.UTF_8));
    }

    static String[] decode(String cursor) {
        try {
            String[] parts = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8).split("\\|");
            if (parts.length != 2) throw new IllegalArgumentException();
            Instant.parse(parts[0]);
            UUID.fromString(parts[1]);
            return parts;
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("cursor is not valid");
        }
    }
}
