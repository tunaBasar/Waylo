package com.waylo.hotelservice.amenity;

import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * D123 section 5: amenity rows in plain SQL. The codes are text[] columns of hotels and room_types (not mapped on the
 * JPA entities), the "has all of" filter is `amenity_codes @> ARRAY[...]` and uses the GIN indexes of V24.
 * Every method runs in a transaction so the RLS tenant context (TenantAwareJpaDialect) applies.
 */
@Repository
public class AmenityRepository {

    private final EntityManager em;

    public AmenityRepository(EntityManager em) {
        this.em = em;
    }

    public record Row(String code, String group, String level, String nameTr, String nameEn) {}

    public record HotelRow(List<String> codes, Integer accessibleRooms, Integer narrowestDoorCm, Integer entranceSteps,
                           java.time.Instant updatedAt) {
        public HotelRow(List<String> codes, Integer accessibleRooms, Integer narrowestDoorCm, Integer entranceSteps) {
            this(codes, accessibleRooms, narrowestDoorCm, entranceSteps, null);
        }
    }

    public record RoomTypeRow(UUID id, String name, List<String> codes) {}

    @Transactional(readOnly = true)
    public List<Row> catalogue() {
        List<?> rows = em.createNativeQuery(
                "SELECT code, group_code, level, name_tr, name_en FROM amenity_catalogue ORDER BY sort_order, code")
                .getResultList();
        List<Row> out = new ArrayList<>(rows.size());
        for (Object o : rows) {
            Object[] r = (Object[]) o;
            out.add(new Row((String) r[0], (String) r[1], (String) r[2], (String) r[3], (String) r[4]));
        }
        return out;
    }

    /** Ids of hotels that have every given hotel level code. */
    @Transactional(readOnly = true)
    public Set<UUID> hotelsWithAll(Collection<String> codes) {
        List<?> rows = em.createNativeQuery(
                        "SELECT id FROM hotels WHERE amenity_codes @> string_to_array(CAST(:csv AS text), ',')"
                                // o3: a stated "no pets" rule wins over the amenity flag
                                + (codes.contains("pets_allowed") ? " AND (pet_kinds IS NULL OR pet_kinds !~* '^\\s*yok')" : ""))
                .setParameter("csv", String.join(",", codes)).getResultList();
        Set<UUID> out = new HashSet<>();
        for (Object o : rows) {
            out.add(uuid(o));
        }
        return out;
    }

    /** Active room types that have every given room level code, grouped by hotel id. */
    @Transactional(readOnly = true)
    public Map<UUID, Set<UUID>> activeRoomTypesWithAll(Collection<String> codes) {
        List<?> rows = em.createNativeQuery(
                        "SELECT id, hotel_id FROM room_types WHERE status = 'ACTIVE' "
                                + "AND amenity_codes @> string_to_array(CAST(:csv AS text), ',')")
                .setParameter("csv", String.join(",", codes)).getResultList();
        Map<UUID, Set<UUID>> out = new HashMap<>();
        for (Object o : rows) {
            Object[] r = (Object[]) o;
            out.computeIfAbsent(uuid(r[1]), k -> new HashSet<>()).add(uuid(r[0]));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public HotelRow hotel(UUID hotelId) {
        List<?> rows = em.createNativeQuery(
                        "SELECT array_to_string(amenity_codes, ','), accessible_rooms, narrowest_door_cm, entrance_steps, amenities_updated_at "
                                + "FROM hotels WHERE id = :id")
                .setParameter("id", hotelId).getResultList();
        if (rows.isEmpty()) {
            return null;
        }
        Object[] r = (Object[]) rows.get(0);
        return new HotelRow(split(r[0]), integer(r[1]), integer(r[2]), integer(r[3]), instant(r.length > 4 ? r[4] : null));
    }

    private static java.time.Instant instant(Object v) {
        if (v == null) return null;
        if (v instanceof java.time.Instant i) return i;
        if (v instanceof java.time.OffsetDateTime o) return o.toInstant();
        if (v instanceof java.sql.Timestamp ts) return ts.toInstant();
        return null;
    }

    /** Room types of a hotel, only the active ones unless includeInactive. */
    @Transactional(readOnly = true)
    public List<RoomTypeRow> roomTypes(UUID hotelId, boolean includeInactive) {
        List<?> rows = em.createNativeQuery(
                        "SELECT id, name, array_to_string(amenity_codes, ',') FROM room_types WHERE hotel_id = :id "
                                + (includeInactive ? "" : "AND status = 'ACTIVE' ") + "ORDER BY name, id")
                .setParameter("id", hotelId).getResultList();
        List<RoomTypeRow> out = new ArrayList<>(rows.size());
        for (Object o : rows) {
            Object[] r = (Object[]) o;
            out.add(new RoomTypeRow(uuid(r[0]), (String) r[1], split(r[2])));
        }
        return out;
    }

    @Transactional
    public void saveHotel(UUID hotelId, Collection<String> codes, Integer accessibleRooms, Integer narrowestDoorCm,
                          Integer entranceSteps) {
        em.createNativeQuery("UPDATE hotels SET amenity_codes = string_to_array(CAST(:csv AS text), ','), "
                        + "accessible_rooms = CAST(:rooms AS int), narrowest_door_cm = CAST(:door AS int), "
                        + "entrance_steps = CAST(:steps AS int), amenities_updated_at = now() WHERE id = :id")
                .setParameter("csv", String.join(",", codes))
                .setParameter("rooms", accessibleRooms == null ? null : accessibleRooms.toString())
                .setParameter("door", narrowestDoorCm == null ? null : narrowestDoorCm.toString())
                .setParameter("steps", entranceSteps == null ? null : entranceSteps.toString())
                .setParameter("id", hotelId)
                .executeUpdate();
    }

    @Transactional
    public void saveRoomType(UUID hotelId, UUID roomTypeId, Collection<String> codes) {
        em.createNativeQuery("UPDATE room_types SET amenity_codes = string_to_array(CAST(:csv AS text), ',') "
                        + "WHERE id = :rt AND hotel_id = :hotel")
                .setParameter("csv", String.join(",", codes))
                .setParameter("rt", roomTypeId).setParameter("hotel", hotelId)
                .executeUpdate();
    }

    private static List<String> split(Object csv) {
        if (csv == null || ((String) csv).isEmpty()) {
            return List.of();
        }
        return Arrays.asList(((String) csv).split(","));
    }

    private static Integer integer(Object o) {
        return o == null ? null : ((Number) o).intValue();
    }

    private static UUID uuid(Object o) {
        return o instanceof UUID u ? u : UUID.fromString(o.toString());
    }
}
