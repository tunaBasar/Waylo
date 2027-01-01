package com.waylo.hotelservice.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/** hideName (D135): "Adımı gösterme", the review shows "Waylo misafiri"; null = show "Ayşe K.". */
public record ReviewRequest(@NotNull UUID orderItemId, @Min(1) @Max(5) int score, @Size(max = 2000) String text, Boolean hideName) {
    public ReviewRequest(UUID orderItemId, int score, String text) {
        this(orderItemId, score, text, null);
    }
}
