package com.waylo.carrentalservice.dto;

import com.waylo.carrentalservice.domain.DriverLicence;
import com.waylo.carrentalservice.domain.LicenceStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public final class LicenceDtos {

    private LicenceDtos() { }

    public record LicenceResponse(LicenceStatus status, String fullName, String licenceClass, LocalDate birthDate,
                                  LocalDate issueDate, LocalDate expiryDate, String rejectReason, Instant reviewedAt,
                                  Instant createdAt) {
        public static LicenceResponse of(DriverLicence l) {
            return new LicenceResponse(l.status, l.fullName, l.licenceClass, l.birthDate, l.issueDate, l.expiryDate,
                    l.rejectReason, l.reviewedAt, l.createdAt);
        }
    }

    public record AdminLicenceResponse(UUID id, UUID userId, LicenceStatus status, String fullName, String licenceClass,
                                       LocalDate birthDate, LocalDate issueDate, LocalDate expiryDate,
                                       String rejectReason, UUID reviewedBy, Instant reviewedAt, Instant createdAt) {
        public static AdminLicenceResponse of(DriverLicence l) {
            return new AdminLicenceResponse(l.id, l.userId, l.status, l.fullName, l.licenceClass, l.birthDate,
                    l.issueDate, l.expiryDate, l.rejectReason, l.reviewedBy, l.reviewedAt, l.createdAt);
        }
    }

    public record LicenceRejectRequest(@NotBlank @Size(min = 3, max = 500) String reason) { }
}
