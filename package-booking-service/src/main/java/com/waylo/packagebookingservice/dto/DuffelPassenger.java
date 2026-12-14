package com.waylo.packagebookingservice.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

/**
 * One adult of a Duffel flight item (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3), in order: names as on the ID, title
 * MR/MRS/MS (optional, else from gender), gender, birth date, nationality, passport fields when the offer asks for them.
 * E-mail and phone are needed on the lead (first) passenger only; Duffel gets the lead's for everyone. Checked by the
 * seat service (422 PASSENGER_DATA_REQUIRED / PASSENGER_DATA_INVALID).
 */
public record DuffelPassenger(
        @NotBlank @Size(max = 80) @Pattern(regexp = "^[\\p{L} '\\-]+$") String firstName,
        @NotBlank @Size(max = 80) @Pattern(regexp = "^[\\p{L} '\\-]+$") String lastName,
        @Pattern(regexp = "MR|MRS|MS") String title,
        @Pattern(regexp = "MALE|FEMALE") String gender,
        LocalDate birthDate,
        @Size(max = 2) String nationality,
        @Size(max = 254) String email,
        @Size(max = 20) String phone,
        @Size(max = 30) String passportNumber,
        @Size(max = 2) String passportCountry,
        LocalDate passportExpiry) {
}
