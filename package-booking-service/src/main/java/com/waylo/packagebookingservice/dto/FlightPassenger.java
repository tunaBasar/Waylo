package com.waylo.packagebookingservice.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

/**
 * One passenger of a FLIGHT package item (FLIGHT-SUPPLIER-CONTRACT.md section 10.2). Same rules as the single passenger
 * fields of {@link FlightOrderCreateRequest}: names as on the ID, identity checked by {@code PassengerIdentity}, seat optional.
 * INTERNAL offers: identityType and identityNumber are required (checked by PassengerIdentity, one hold per passenger).
 * DUFFEL offers (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3): the fields after seatNumber, one entry per adult in order, e-mail
 * and phone on the first (lead) only, identity optional; one hold for all passengers.
 */
public record FlightPassenger(
        @NotBlank @Size(max = 80) @Pattern(regexp = "^[\\p{L} '\\-]+$") String firstName,
        @NotBlank @Size(max = 80) @Pattern(regexp = "^[\\p{L} '\\-]+$") String lastName,
        @Pattern(regexp = "TCKN|PASSPORT") String identityType,
        @Size(max = 30) String identityNumber,
        @Size(max = 2) String nationality,
        @Size(max = 5) String seatNumber,
        @Pattern(regexp = "MR|MRS|MS") String title,
        @Pattern(regexp = "MALE|FEMALE") String gender,
        LocalDate birthDate,
        @Size(max = 254) String email,
        @Size(max = 20) String phone,
        @Size(max = 30) String passportNumber,
        @Size(max = 2) String passportCountry,
        LocalDate passportExpiry,
        @Pattern(regexp = "ADULT|CHILD|INFANT") String type,
        @jakarta.validation.constraints.Min(0) @jakarta.validation.constraints.Max(17) Integer infantOf) {

    /** An adult (before D115). */
    public FlightPassenger(String firstName, String lastName, String identityType, String identityNumber,
                           String nationality, String seatNumber, String title, String gender, LocalDate birthDate,
                           String email, String phone, String passportNumber, String passportCountry,
                           LocalDate passportExpiry) {
        this(firstName, lastName, identityType, identityNumber, nationality, seatNumber, title, gender, birthDate, email,
                phone, passportNumber, passportCountry, passportExpiry, null, null);
    }

    /** ADULT, CHILD or INFANT (FLIGHT-CHILDREN-CONTRACT.md 2); null = ADULT. */
    public String typeOrAdult() { return type == null || type.isBlank() ? "ADULT" : type; }

    public boolean infant() { return "INFANT".equals(type); }

    /** INTERNAL passenger (no Duffel fields). */
    public FlightPassenger(String firstName, String lastName, String identityType, String identityNumber,
                           String nationality, String seatNumber) {
        this(firstName, lastName, identityType, identityNumber, nationality, seatNumber, null, null, null, null, null,
                null, null, null);
    }

    /** The Duffel passenger sent to the seat service. */
    public DuffelPassenger toDuffel() {
        return new DuffelPassenger(firstName, lastName, title, gender, birthDate, nationality, email, phone,
                passportNumber, passportCountry, passportExpiry, type, infantOf);
    }
}
