package com.waylo.packagebookingservice.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * One passenger of a FLIGHT package item (FLIGHT-SUPPLIER-CONTRACT.md section 10.2). Same rules as the single passenger
 * fields of {@link FlightOrderCreateRequest}: names as on the ID, identity checked by {@code PassengerIdentity}, seat optional.
 */
public record FlightPassenger(
        @NotBlank @Size(max = 80) @Pattern(regexp = "^[\\p{L} '\\-]+$") String firstName,
        @NotBlank @Size(max = 80) @Pattern(regexp = "^[\\p{L} '\\-]+$") String lastName,
        @NotBlank @Pattern(regexp = "TCKN|PASSPORT") String identityType,
        @NotBlank @Size(max = 30) String identityNumber,
        @Size(max = 2) String nationality,
        @Size(max = 5) String seatNumber) {}
