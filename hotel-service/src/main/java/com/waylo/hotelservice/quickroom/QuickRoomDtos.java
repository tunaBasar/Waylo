package com.waylo.hotelservice.quickroom;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** D137 "Küçük işletme": the first room on one screen. */
public final class QuickRoomDtos {

    private QuickRoomDtos() {}

    /**
     * name, how many of it (allotment of every night), people (max occupancy, adults), price of a night for that many people,
     * breakfast included or not, free cancellation until so many days before arrival (null: not refundable).
     * roomCode and planCode are optional ("Gelişmiş"); without them the server makes them from the name.
     */
    public record QuickRoomRequest(
            @NotBlank @Size(max = 120) String name,
            @NotNull @Min(1) @Max(10000) Integer rooms,
            @NotNull @Min(1) @Max(20) Integer persons,
            @NotNull @DecimalMin("0.01") @Digits(integer = 10, fraction = 2) BigDecimal nightPrice,
            boolean breakfastIncluded,
            @Min(0) @Max(365) Integer freeCancellationDaysBefore,
            @Pattern(regexp = "^[A-Z0-9_]{2,30}$") String roomCode,
            @Pattern(regexp = "^[A-Z0-9_]{2,30}$") String planCode) {}

    public record QuickRoomResponse(UUID roomTypeId, String roomCode, UUID ratePlanId, String planCode, String currency,
                                    LocalDate from, LocalDate to, int nights) {}
}
