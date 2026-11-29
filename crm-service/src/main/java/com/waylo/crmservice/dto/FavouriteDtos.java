package com.waylo.crmservice.dto;

import java.time.Instant;
import java.util.UUID;

public final class FavouriteDtos {
    private FavouriteDtos() {}

    public record FavouriteHotelResponse(UUID hotelId, Instant createdAt) {}
}
