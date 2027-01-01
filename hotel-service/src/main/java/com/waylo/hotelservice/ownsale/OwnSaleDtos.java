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
            @Size(max = 500) String note,
            /** D133, all optional. */
            @Size(max = 30) @jakarta.validation.constraints.Pattern(regexp = "^[+0-9 ()-]{0,30}$") String guestPhone,
            @Min(1) @Max(60) Integer persons,
            @jakarta.validation.constraints.Pattern(regexp = "^(PHONE|WHATSAPP|WALK_IN|OTHER_SITE)?$") String source) {
        public OwnSaleRequest(UUID roomTypeId, LocalDate checkIn, LocalDate checkOut, Integer rooms, String guestName, String note) {
            this(roomTypeId, checkIn, checkOut, rooms, guestName, note, null, null, null);
        }
    }

    /** D133: the guest details of an own sale can be corrected; dates, room type and rooms stay (take back and enter anew). */
    public record OwnSaleUpdateRequest(
            @Size(max = 120) String guestName,
            @Size(max = 500) String note,
            @Size(max = 30) @jakarta.validation.constraints.Pattern(regexp = "^[+0-9 ()-]{0,30}$") String guestPhone,
            @Min(1) @Max(60) Integer persons,
            @jakarta.validation.constraints.Pattern(regexp = "^(PHONE|WHATSAPP|WALK_IN|OTHER_SITE)?$") String source) {}

    public record OwnSaleResponse(
            UUID id, UUID hotelId, UUID roomTypeId, LocalDate checkIn, LocalDate checkOut, int rooms,
            String guestName, String note, UUID createdBy, Instant createdAt, Instant cancelledAt,
            String guestPhone, Integer persons, String source) {

        public static OwnSaleResponse of(OwnSale s) {
            return new OwnSaleResponse(s.getId(), s.getHotelId(), s.getRoomTypeId(), s.getCheckIn(), s.getCheckOut(),
                    s.getRooms(), s.getGuestName(), s.getNote(), s.getCreatedBy(), s.getCreatedAt(), s.getCancelledAt(),
                    s.getGuestPhone(), s.getPersons(), s.getSource());
        }
    }
}
