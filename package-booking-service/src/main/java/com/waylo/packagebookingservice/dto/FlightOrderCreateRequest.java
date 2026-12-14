package com.waylo.packagebookingservice.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

/**
 * seatNumber optional: omitted = cheapest free seat of the offered cabin. Names as on the ID. Identity: TCKN or PASSPORT +
 * nationality (SHGM), required for INTERNAL offers and optional for DUFFEL ("DFL.") offers. The passenger* and passport*
 * fields are for DUFFEL offers (DUFFEL-ADAPTER-CONTRACT.md 5): required exactly when the offer's passengerFields say so,
 * checked by the seat service (422 PASSENGER_DATA_REQUIRED naming the field); INTERNAL offers ignore them.
 */
public record FlightOrderCreateRequest(
        @NotBlank @Size(max = 600) String offerId,
        @Size(max = 5) String seatNumber,
        @NotBlank @Size(max = 80) @Pattern(regexp = "^[\\p{L} '\\-]+$") String passengerFirstName,
        @NotBlank @Size(max = 80) @Pattern(regexp = "^[\\p{L} '\\-]+$") String passengerLastName,
        @Size(max = 50) String promoCode,
        @Pattern(regexp = "TCKN|PASSPORT") String identityType,
        @Size(max = 30) String identityNumber,
        @Size(max = 2) String nationality,
        @Pattern(regexp = "MALE|FEMALE") String passengerGender,
        LocalDate passengerBirthDate,
        @Size(max = 254) String passengerEmail,
        @Size(max = 20) String passengerPhone,
        @Size(max = 30) String passportNumber,
        @Size(max = 2) String passportCountry,
        LocalDate passportExpiry,
        /** DUFFEL offers only (SEAT-MAP-CONTRACT.md 6.3): at most one seat per passenger and segment; INTERNAL 422 SEATS_NOT_SUPPORTED. */
        @Size(max = 18) java.util.List<@jakarta.validation.constraints.NotNull @jakarta.validation.Valid SeatChoice> seats,
        /**
         * DUFFEL offers only (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3): one entry per adult, in order; the flat passenger
         * fields are then the lead's (filled from passengers[0] when blank). Null = the flat fields are the one adult.
         * D115: adults, children and infants (type, infantOf), at most 18 (9 seated plus one infant per adult).
         */
        @Size(max = 18) java.util.List<@jakarta.validation.constraints.NotNull @jakarta.validation.Valid DuffelPassenger> passengers,
        /** DUFFEL offers only (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 2): extra bags [{id, quantity}]. */
        @Size(max = 60) java.util.List<@jakarta.validation.constraints.NotNull @jakarta.validation.Valid BagChoice> bags) {

    public FlightOrderCreateRequest(String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
                                    String promoCode, String identityType, String identityNumber, String nationality,
                                    String passengerGender, LocalDate passengerBirthDate, String passengerEmail,
                                    String passengerPhone, String passportNumber, String passportCountry,
                                    LocalDate passportExpiry, java.util.List<SeatChoice> seats) {
        this(offerId, seatNumber, passengerFirstName, passengerLastName, promoCode, identityType, identityNumber, nationality,
                passengerGender, passengerBirthDate, passengerEmail, passengerPhone, passportNumber, passportCountry,
                passportExpiry, seats, null, null);
    }

    public FlightOrderCreateRequest(String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
                                    String promoCode, String identityType, String identityNumber, String nationality,
                                    String passengerGender, LocalDate passengerBirthDate, String passengerEmail,
                                    String passengerPhone, String passportNumber, String passportCountry,
                                    LocalDate passportExpiry) {
        this(offerId, seatNumber, passengerFirstName, passengerLastName, promoCode, identityType, identityNumber, nationality,
                passengerGender, passengerBirthDate, passengerEmail, passengerPhone, passportNumber, passportCountry,
                passportExpiry, (java.util.List<SeatChoice>) null);
    }

    public FlightOrderCreateRequest(String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
                                    String promoCode, String identityType, String identityNumber, String nationality) {
        this(offerId, seatNumber, passengerFirstName, passengerLastName, promoCode, identityType, identityNumber, nationality,
                null, null, null, null, null, null, null, (java.util.List<SeatChoice>) null);
    }
}
