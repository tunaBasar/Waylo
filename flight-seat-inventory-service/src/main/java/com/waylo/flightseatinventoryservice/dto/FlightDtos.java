package com.waylo.flightseatinventoryservice.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public final class FlightDtos {
    private FlightDtos() {}

    /** seatNumber optional: omitted = cheapest free seat of the offered cabin. Identity is validated by package-booking, stored as given.
     *  The passenger fields after nationality are for DUFFEL offers (DUFFEL-ADAPTER-CONTRACT.md 5) and validated here. */
    public record HoldRequest(
            @NotBlank String offerId,
            String seatNumber,
            @NotBlank @Size(max = 80) @Pattern(regexp = "^[\\p{L} '\\-]+$") String passengerFirstName,
            @NotBlank @Size(max = 80) @Pattern(regexp = "^[\\p{L} '\\-]+$") String passengerLastName,
            @NotNull UUID principalUserId,
            @NotBlank @Size(max = 100) String idempotencyKey,
            @Size(max = 100) String orderCorrelationId,
            @Pattern(regexp = "TCKN|PASSPORT") String identityType,
            @Size(max = 30) String identityNumber,
            @Size(max = 2) String nationality,
            @Pattern(regexp = "MALE|FEMALE") String passengerGender,
            java.time.LocalDate passengerBirthDate,
            @Size(max = 254) String passengerEmail,
            @Size(max = 20) String passengerPhone,
            @Size(max = 30) String passportNumber,
            @Size(max = 2) String passportCountry,
            java.time.LocalDate passportExpiry,
            @Size(max = 18) java.util.List<com.waylo.flightseatinventoryservice.supplier.SupplierDtos.SeatChoice> seats,
            @Size(max = 9) java.util.List<com.waylo.flightseatinventoryservice.supplier.SupplierDtos.PassengerInput> passengers,
            @Size(max = 60) java.util.List<com.waylo.flightseatinventoryservice.supplier.SupplierDtos.BagChoice> bags,
            String passengerType) {} // ADULT | CHILD, null = ADULT; checked in HoldCommand (422, D124)
}
