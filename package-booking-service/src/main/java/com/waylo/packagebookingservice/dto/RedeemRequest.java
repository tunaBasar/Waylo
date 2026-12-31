package com.waylo.packagebookingservice.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** pickupOdometer and pickupFuel (eighths, 0 to 8) are optional values of a CAR pickup (DECISIONS-3112 1.3). */
public record RedeemRequest(@NotBlank @Size(max = 200) String payload,
                            @Min(0) @Max(9_999_999) Integer pickupOdometer,
                            @Min(0) @Max(8) Integer pickupFuel) {
    public RedeemRequest(String payload) { this(payload, null, null); }
}
