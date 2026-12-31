package com.waylo.hotelservice.ownsale;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public final class OwnSaleDtos {

    private OwnSaleDtos() {}

    public record OwnSaleRequest(
            @NotNull UUID roomTypeId,
            @NotNull LocalDate checkIn,
            @NotNull LocalDate checkOut,
            @NotNull @Min(1) @Max(100) Integer rooms,
            @Size(max = 120) String guestName,
            @Size(max = 500) String note) {}

    public record OwnSaleResponse(
            UUID id, UUID hotelId, UUID roomTypeId, LocalDate checkIn, LocalDate checkOut, int rooms,
            String guestName, String note, UUID createdBy, Instant createdAt, Instant cancelledAt) {

        public static OwnSaleResponse of(OwnSale s) {
            return new OwnSaleResponse(s.getId(), s.getHotelId(), s.getRoomTypeId(), s.getCheckIn(), s.getCheckOut(),
                    s.getRooms(), s.getGuestName(), s.getNote(), s.getCreatedBy(), s.getCreatedAt(), s.getCancelledAt());
        }
    }
}
