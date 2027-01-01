package com.waylo.hotelservice.amenity;

import com.waylo.hotelservice.amenity.AmenityDtos.Access;
import com.waylo.hotelservice.amenity.AmenityDtos.CatalogueItem;
import com.waylo.hotelservice.amenity.AmenityDtos.HotelAmenities;
import com.waylo.hotelservice.amenity.AmenityDtos.RoomTypeAmenities;
import com.waylo.hotelservice.amenity.AmenityDtos.RoomTypeCodes;
import com.waylo.hotelservice.amenity.AmenityDtos.UpdateRequest;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** D123 section 5: the fixed catalogue, what a hotel entered, and the "has all of these" search filter. */
@Service
public class AmenityService {

    static final String ACCESSIBILITY = "ACCESSIBILITY";
    static final int MAX_FILTER_CODES = 30;

    private final AmenityRepository repository;
    private volatile Map<String, CatalogueItem> catalogue;

    public AmenityService(AmenityRepository repository) {
        this.repository = repository;
    }

    /** Catalogue in display order; fixed by V24, so it is read once. */
    public List<CatalogueItem> catalogue() {
        return List.copyOf(byCode().values());
    }

    /**
     * Parses the `amenities` query values (repeated or comma separated). Unknown code: 400 INVALID_AMENITY.
     * Returns null when no code was given, so callers keep their unfiltered path.
     */
    public AmenityMatch match(List<String> raw) {
        Set<String> codes = clean(raw);
        if (codes.isEmpty()) {
            return null;
        }
        if (codes.size() > MAX_FILTER_CODES) {
            throw new AmenityValidationException("INVALID_AMENITY", "at most " + MAX_FILTER_CODES + " amenities");
        }
        Map<String, CatalogueItem> known = byCode();
        List<String> hotelLevel = new ArrayList<>();
        List<String> roomLevel = new ArrayList<>();
        for (String code : codes) {
            CatalogueItem item = known.get(code);
            if (item == null) {
                throw new AmenityValidationException("INVALID_AMENITY", "unknown amenity: " + code);
            }
            ("ROOM".equals(item.level()) ? roomLevel : hotelLevel).add(code);
        }
        Set<UUID> hotels = hotelLevel.isEmpty() ? null : repository.hotelsWithAll(hotelLevel);
        Map<UUID, Set<UUID>> rooms = roomLevel.isEmpty() ? null : repository.activeRoomTypesWithAll(roomLevel);
        Set<UUID> ids;
        if (hotels == null) {
            ids = new HashSet<>(rooms.keySet());
        } else {
            ids = hotels;
            if (rooms != null) {
                ids.retainAll(rooms.keySet());
            }
        }
        return new AmenityMatch(ids, rooms);
    }

    public HotelAmenities get(UUID hotelId, boolean includeInactiveRoomTypes) {
        AmenityRepository.HotelRow row = repository.hotel(hotelId);
        if (row == null) {
            throw new ResourceNotFoundException("Hotel", "id", hotelId);
        }
        Map<String, CatalogueItem> known = byCode();
        List<RoomTypeAmenities> roomTypes = repository.roomTypes(hotelId, includeInactiveRoomTypes).stream()
                .map(r -> new RoomTypeAmenities(r.id(), r.name(), ordered(r.codes(), known)))
                .toList();
        List<String> hotelCodes = ordered(row.codes(), known);
        boolean entered = row.accessibleRooms() != null || row.narrowestDoorCm() != null || row.entranceSteps() != null
                || hasAccessibility(hotelCodes, known)
                || roomTypes.stream().anyMatch(r -> hasAccessibility(r.codes(), known));
        return new HotelAmenities(hotelId, hotelCodes, roomTypes,
                new Access(row.accessibleRooms(), row.narrowestDoorCm(), row.entranceSteps(), row.updatedAt()), entered);
    }

    /** Replaces the hotel's amenities. Codes must exist and have the right level; numbers must be in range. */
    @Transactional
    public HotelAmenities update(UUID hotelId, UpdateRequest request) {
        if (repository.hotel(hotelId) == null) {
            throw new ResourceNotFoundException("Hotel", "id", hotelId);
        }
        Set<String> hotelCodes = validated(request.hotelCodes(), "HOTEL");
        range(request.accessibleRooms(), 0, 10000, "accessibleRooms");
        range(request.narrowestDoorCm(), 30, 300, "narrowestDoorCm");
        range(request.entranceSteps(), 0, 100, "entranceSteps");
        Set<UUID> ownRoomTypes = new HashSet<>();
        repository.roomTypes(hotelId, true).forEach(r -> ownRoomTypes.add(r.id()));
        Map<UUID, Set<String>> roomCodes = new LinkedHashMap<>();
        for (RoomTypeCodes rt : request.roomTypes() == null ? List.<RoomTypeCodes>of() : request.roomTypes()) {
            if (rt == null || rt.roomTypeId() == null || !ownRoomTypes.contains(rt.roomTypeId())) {
                throw new AmenityValidationException("INVALID_AMENITY", "room type does not belong to this hotel");
            }
            roomCodes.put(rt.roomTypeId(), validated(rt.codes(), "ROOM"));
        }
        repository.saveHotel(hotelId, hotelCodes, request.accessibleRooms(), request.narrowestDoorCm(),
                request.entranceSteps());
        roomCodes.forEach((id, codes) -> repository.saveRoomType(hotelId, id, codes));
        return get(hotelId, true);
    }

    private Set<String> validated(List<String> raw, String level) {
        Set<String> codes = clean(raw);
        Map<String, CatalogueItem> known = byCode();
        for (String code : codes) {
            CatalogueItem item = known.get(code);
            if (item == null) {
                throw new AmenityValidationException("INVALID_AMENITY", "unknown amenity: " + code);
            }
            if (!level.equals(item.level())) {
                throw new AmenityValidationException("INVALID_AMENITY",
                        code + " is a " + item.level().toLowerCase() + " level amenity");
            }
        }
        return codes;
    }

    private static void range(Integer value, int min, int max, String field) {
        if (value != null && (value < min || value > max)) {
            throw new AmenityValidationException("INVALID_AMENITY", field + " must be between " + min + " and " + max);
        }
    }

    private static Set<String> clean(List<String> raw) {
        Set<String> out = new LinkedHashSet<>();
        if (raw == null) {
            return out;
        }
        for (String value : raw) {
            if (value == null) {
                continue;
            }
            for (String part : value.split(",")) {
                String code = part.trim();
                if (!code.isEmpty()) {
                    out.add(code);
                }
            }
        }
        return out;
    }

    private static boolean hasAccessibility(List<String> codes, Map<String, CatalogueItem> known) {
        return codes.stream().map(known::get).anyMatch(i -> i != null && ACCESSIBILITY.equals(i.group()));
    }

    /** Known codes in catalogue order (a code removed from the catalogue is simply not shown). */
    private static List<String> ordered(List<String> codes, Map<String, CatalogueItem> known) {
        Set<String> have = new HashSet<>(codes);
        return known.keySet().stream().filter(have::contains).toList();
    }

    private Map<String, CatalogueItem> byCode() {
        Map<String, CatalogueItem> current = catalogue;
        if (current == null) {
            Map<String, CatalogueItem> loaded = new LinkedHashMap<>();
            for (AmenityRepository.Row r : repository.catalogue()) {
                loaded.put(r.code(), new CatalogueItem(r.code(), r.group(), r.level(), r.nameTr(), r.nameEn()));
            }
            current = java.util.Collections.unmodifiableMap(loaded);
            catalogue = current;
        }
        return current;
    }
}
