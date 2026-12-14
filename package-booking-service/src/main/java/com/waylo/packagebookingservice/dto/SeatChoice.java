package com.waylo.packagebookingservice.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/** A Duffel seat chosen from GET /api/flight-offers/{offerId}/seat-map (SEAT-MAP-CONTRACT.md 6.3), one per segment. */
public record SeatChoice(@NotNull @Min(0) @Max(1) Integer segmentIndex,
                         @NotBlank @Pattern(regexp = "^[0-9]{1,3}[A-Za-z]$") String designator) {

    /** Stable text for idempotency keys: "0:12A,1:14C". */
    public static String key(java.util.List<SeatChoice> seats) {
        if (seats == null || seats.isEmpty()) return "";
        return seats.stream().map(s -> s.segmentIndex() + ":" + (s.designator() == null ? "" : s.designator().trim().toUpperCase()))
                .sorted().collect(java.util.stream.Collectors.joining(","));
    }
}
