package com.waylo.hotelservice.channel;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** Wire format of /api/channel/v1 (English, stable, documented in docs/CHANNEL-API.md). */
public final class ChannelDtos {

    private ChannelDtos() {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Envelope<T>(T data, String nextCursor) {
        public static <T> Envelope<T> of(T data) { return new Envelope<>(data, null); }
    }

    public record ErrorBody(Error error) {
        public record Error(String code, String message) {}
        public static ErrorBody of(String code, String message) { return new ErrorBody(new Error(code, message)); }
    }

    public record RoomTypeView(UUID id, String code, String name, int maxOccupancy) {}
    public record RatePlanView(UUID id, String code, String name) {}
    public record HotelView(UUID id, String name, String city, List<RoomTypeView> roomTypes, List<RatePlanView> ratePlans) {}

    /** available = allotment - outOfService - held - confirmed - ownSold (the one formula of the hotel service). */
    public record AvailabilityView(UUID roomTypeId, LocalDate date, int allotment, int outOfService, int sold, int available,
                                   boolean stopSell) {}

    public record AvailabilityItem(@NotNull UUID roomTypeId, @NotNull LocalDate date,
                                   @Min(0) @Max(10000) Integer allotment, @Min(0) Integer outOfService, Boolean stopSell) {}
    public record AvailabilityUpdate(@NotEmpty @Size(max = 400) @Valid List<AvailabilityItem> items) {}

    public record RateView(UUID roomTypeId, UUID ratePlanId, LocalDate date, int occupancy, BigDecimal amount, String currency) {}

    public record RateItem(@NotNull UUID roomTypeId, @NotNull UUID ratePlanId, @NotNull LocalDate date,
                           @NotNull @Min(1) @Max(30) Integer occupancy,
                           @NotNull @DecimalMin("0.01") @Digits(integer = 10, fraction = 2) BigDecimal amount,
                           @NotNull @Pattern(regexp = "^[A-Z]{3}$") String currency) {}
    public record RateUpdate(@NotEmpty @Size(max = 500) @Valid List<RateItem> items) {}

    /** A Waylo reservation of the organization's hotels. amount = what the guest paid for the stay. */
    public record ReservationView(UUID id, UUID hotelId, UUID roomTypeId, UUID ratePlanId, LocalDate checkIn, LocalDate checkOut,
                                  int rooms, String status, BigDecimal amount, String currency, Instant confirmedAt,
                                  Instant cancelledAt, Instant updatedAt) {}

    // ---- key management (partner panel, JWT) ----

    public record KeyCreateRequest(@NotNull @Size(min = 1, max = 80) String name, @NotEmpty Set<ChannelPermission> permissions) {}

    public record KeyView(UUID id, String name, String prefix, List<ChannelPermission> permissions, Instant createdAt,
                          Instant lastUsedAt, Instant revokedAt) {
        public static KeyView of(ChannelApiKey k) {
            return new KeyView(k.getId(), k.getName(), k.getKeyPrefix(),
                    ChannelPermission.parse(k.getPermissions()).stream().sorted().toList(),
                    k.getCreatedAt(), k.getLastUsedAt(), k.getRevokedAt());
        }
    }

    /** Returned once on creation. {@code secret} is the only time the full key leaves the server. */
    public record CreatedKeyView(KeyView key, String secret) {}
}
