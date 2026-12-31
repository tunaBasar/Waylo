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

    /** JSON keeps the name createdAt that web and app read; its value is the latest upload (submitted_at, V12). */
    static Instant uploadedAt(DriverLicence l) {
        return l.submittedAt != null ? l.submittedAt : l.createdAt;
    }

    public record LicenceResponse(LicenceStatus status, String fullName, String licenceClass, LocalDate birthDate,
                                  LocalDate issueDate, LocalDate expiryDate, String rejectReason, Instant reviewedAt,
                                  Instant createdAt) {
        public static LicenceResponse of(DriverLicence l) {
            return new LicenceResponse(l.status, l.fullName, l.licenceClass, l.birthDate, l.issueDate, l.expiryDate,
                    l.rejectReason, l.reviewedAt, uploadedAt(l));
        }
    }

    public record AdminLicenceResponse(UUID id, UUID userId, LicenceStatus status, String fullName, String licenceClass,
                                       LocalDate birthDate, LocalDate issueDate, LocalDate expiryDate,
                                       String rejectReason, UUID reviewedBy, Instant reviewedAt, Instant createdAt) {
        public static AdminLicenceResponse of(DriverLicence l) {
            return new AdminLicenceResponse(l.id, l.userId, l.status, l.fullName, l.licenceClass, l.birthDate,
                    l.issueDate, l.expiryDate, l.rejectReason, l.reviewedBy, l.reviewedAt, uploadedAt(l));
        }
    }

    public record LicenceRejectRequest(@NotBlank @Size(min = 3, max = 500) String reason) { }
}
