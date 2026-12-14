package com.waylo.packagebookingservice.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * An extra bag of a Duffel flight item (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 2): the id from
 * GET /api/flight-offers/{offerId}/extras and how many pieces (default 1). The seat service checks the maximum.
 */
public record BagChoice(@NotBlank @Size(max = 100) String id, @Min(1) @Max(9) Integer quantity) {

    /** Stable text for idempotency keys: "ase_1x2,ase_2x1". */
    public static String key(java.util.List<BagChoice> bags) {
        if (bags == null || bags.isEmpty()) return "";
        return bags.stream().map(b -> b.id().trim() + "x" + (b.quantity() == null ? 1 : b.quantity()))
                .sorted().collect(java.util.stream.Collectors.joining(","));
    }
}
