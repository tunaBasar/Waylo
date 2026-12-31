package com.waylo.hotelservice.dto;

import com.waylo.hotelservice.domain.HoldStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Response body for a hotel hold operation.
 */
public record HotelHoldResponse(
        UUID holdId,
        UUID quoteId,
        UUID hotelId,
        UUID organizationId,
        UUID roomTypeId,
        UUID ratePlanId,
        LocalDate checkIn,
        LocalDate checkOut,
        int nights,
        int rooms,
        HoldStatus status,
        String currency,
        BigDecimal totalAmount,
        Instant expiresAt,
        Instant confirmedAt,
        Instant releasedAt,
        Instant createdAt,
        /** Rate plan cancellation policy snapshot of the quote (FREE_CANCELLATION | NON_REFUNDABLE). */
        String cancellationPolicy,
        /** Days before check-in until which cancellation is free (null for NON_REFUNDABLE or unknown). */
        Integer freeCancellationDaysBefore,
        /** Display names for order cards, vouchers and mails (nullable). */
        String hotelName,
        String roomTypeName,
        /** Guests of the quote (0 / empty when the quote is gone). */
        int adults,
        List<Integer> childrenAges,
        /** D121: who sleeps in which room, from the room type's limits at hold time; null when the room type is gone. */
        List<RoomGuestAgesResponse> roomGuests
) {}
