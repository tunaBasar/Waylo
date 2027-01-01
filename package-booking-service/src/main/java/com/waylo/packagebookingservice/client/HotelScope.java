package com.waylo.packagebookingservice.client;

import java.util.List;
import java.util.UUID;

/**
 * D148: the hotels an allowed caller may see inside his organization. all = every hotel (organization owner and staff,
 * and every caller of a car, bus or agency company); otherwise only {@code hotels} (HOTEL_OWNER, HOTEL_MANAGER,
 * HOTEL_STAFF carry a hotel). Queries take {@link #all()} and {@link #queryHotels()}; single rows use {@link #covers}.
 */
public record HotelScope(boolean all, List<UUID> hotels) {

    /** Never a hotel id: keeps "in :hotels" valid when the list is empty. */
    static final UUID NONE = new UUID(0L, 0L);

    public static HotelScope of(AuthAccessClient.AccessDecision d) {
        if (d == null) return new HotelScope(false, List.of());
        List<UUID> ids = d.hotelIds() == null ? List.of() : List.copyOf(d.hotelIds());
        if (d.allHotels() != null) return new HotelScope(d.allHotels(), ids);
        // auth before D148: organization wide only without any hotel role
        boolean hotelRole = d.roles() != null && d.roles().stream().anyMatch(r -> r != null && r.startsWith("HOTEL_"));
        return new HotelScope(!hotelRole, List.of());
    }

    public static HotelScope everything() { return new HotelScope(true, List.of()); }

    /** A row without a hotel (car, bus, tour item) is for the organization-wide roles only. */
    public boolean covers(UUID hotelId) {
        return all || (hotelId != null && hotels.contains(hotelId));
    }

    public List<UUID> queryHotels() {
        return hotels.isEmpty() ? List.of(NONE) : hotels;
    }
}
