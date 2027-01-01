package com.waylo.hotelservice.amenity;

import java.util.List;
import java.util.UUID;

/** Shapes of the D123 amenity endpoints. */
public final class AmenityDtos {

    private AmenityDtos() {}

    /** One catalogue entry. group: GENERAL, POOL_WELLNESS, FAMILY, ROOM, FOOD, BUSINESS, ACCESSIBILITY. level: HOTEL or ROOM. */
    public record CatalogueItem(String code, String group, String level, String nameTr, String nameEn) {}

    public record RoomTypeAmenities(UUID roomTypeId, String name, List<String> codes) {}

    /** The three numbers of the accessibility block; null means the hotel has not entered that number. updatedAt: the hotel's
     *  last amenity or accessibility save (V27), null before that. */
    public record Access(Integer accessibleRooms, Integer narrowestDoorCm, Integer entranceSteps, java.time.Instant updatedAt) {
        public Access(Integer accessibleRooms, Integer narrowestDoorCm, Integer entranceSteps) {
            this(accessibleRooms, narrowestDoorCm, entranceSteps, null);
        }
    }

    /**
     * What the hotel entered. accessibilityEntered is true only when the hotel chose at least one accessibility code
     * (hotel or room level) or entered at least one of the three numbers; it is never derived from other fields.
     */
    public record HotelAmenities(UUID hotelId, List<String> hotelCodes, List<RoomTypeAmenities> roomTypes,
                                 Access access, boolean accessibilityEntered) {}

    public record RoomTypeCodes(UUID roomTypeId, List<String> codes) {}

    /** PUT body: replaces everything the hotel entered. A room type missing from roomTypes keeps its codes. */
    public record UpdateRequest(List<String> hotelCodes, List<RoomTypeCodes> roomTypes, Integer accessibleRooms,
                                Integer narrowestDoorCm, Integer entranceSteps) {}
}
