package com.waylo.crmservice.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Saved travellers (SAVED-TRAVELLERS-CONTRACT.md). */
public final class TravellerDtos {

    private TravellerDtos() {}

    /** Create and update body. identityType TCKN | PASSPORT | null; dates ISO yyyy-MM-dd. */
    public record TravellerRequest(String firstName, String lastName, String gender, LocalDate birthDate, String nationality,
                                   String identityType, String identityNumber, String passportCountry,
                                   LocalDate passportExpiry) { }

    /** The full identityNumber is returned to the owner only (it fills forms); the UI shows maskedIdentity. */
    @JsonInclude(JsonInclude.Include.ALWAYS)
    public record TravellerResponse(UUID id, String firstName, String lastName, String gender, LocalDate birthDate,
                                    String nationality, String identityType, String identityNumber, String maskedIdentity,
                                    String passportCountry, LocalDate passportExpiry, Instant lastUsedAt,
                                    Instant createdAt, Instant updatedAt) { }
}
