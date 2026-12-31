package com.waylo.packagebookingservice.dto;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.UUID;
/** contactPhone/contactEmail/kvkkConsent: BUS-COMPLIANCE-CONTRACT.md section 3, enforced by bus-service on hold. */
public record BusOrderCreateRequest(@NotNull UUID tripId, @Min(0) int fromSeq, @Min(1) int toSeq,
        @NotNull @Size(min = 1, max = 5) List<@Valid Passenger> passengers,
        @Size(max = 50) String promoCode,
        @Size(max = 30) String contactPhone, @Size(max = 200) String contactEmail, Boolean kvkkConsent) {
    public BusOrderCreateRequest(UUID tripId, int fromSeq, int toSeq, List<Passenger> passengers, String promoCode) {
        this(tripId, fromSeq, toSeq, passengers, promoCode, null, null, null);
    }
    /**
     * disabled: optional "Engelli yolcu" flag of the seat. birthDate and the guardian (DECISIONS-3112 3.1) are checked by
     * bus-service against the departure day; guardianSeatNo names an adult of the same purchase as the guardian.
     */
    public record Passenger(@Min(1) int seatNo, @NotBlank @Size(min = 2, max = 150) String name,
                            @NotBlank @Pattern(regexp = "FEMALE|MALE") String gender,
                            @NotBlank @Pattern(regexp = "TCKN|PASSPORT") String identityType,
                            @NotBlank @Size(max = 30) String identityNumber, @Size(max = 2) String nationality,
                            Boolean disabled, java.time.LocalDate birthDate, @Size(max = 150) String guardianName,
                            @Size(max = 30) String guardianPhone, Integer guardianSeatNo) {
        public Passenger(int seatNo, String name, String gender, String identityType, String identityNumber, String nationality) {
            this(seatNo, name, gender, identityType, identityNumber, nationality, null);
        }
        public Passenger(int seatNo, String name, String gender, String identityType, String identityNumber, String nationality,
                         Boolean disabled) {
            this(seatNo, name, gender, identityType, identityNumber, nationality, disabled, null, null, null, null);
        }
    }
}
