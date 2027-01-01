package com.waylo.hotelservice.documents;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class HotelDocumentDtos {

    private HotelDocumentDtos() { }

    public record DocumentView(UUID id, HotelDocumentType type, UUID hotelId, String hotelName, String documentNumber,
                               LocalDate validUntil, HotelDocumentStatus status, String rejectReason, String fileName,
                               String contentType, long sizeBytes, Instant createdAt, Instant reviewedAt) {
        static DocumentView of(HotelDocument d, String hotelName) {
            return new DocumentView(d.id, d.type, d.hotelId, hotelName, d.documentNumber, d.validUntil, d.status,
                    d.rejectReason, d.fileName, d.contentType, d.sizeBytes, d.createdAt, d.reviewedAt);
        }
    }

    public record AdminDocumentView(UUID id, HotelDocumentType type, UUID hotelId, String hotelName,
                                    String documentNumber, LocalDate validUntil, HotelDocumentStatus status,
                                    String rejectReason, String fileName, String contentType, long sizeBytes,
                                    Instant createdAt, Instant reviewedAt, UUID organizationId,
                                    String organizationName, String hotelCity, UUID reviewedBy,
                                    Instant approvalRevokedAt,
                                    /** w1: auth-service answered without this organization: "Silinmiş işletme" */ boolean organizationDeleted) {
        static AdminDocumentView of(DocumentView v, UUID organizationId, String organizationName, String hotelCity) {
            return of(v, organizationId, organizationName, hotelCity, null, null);
        }

        static AdminDocumentView of(DocumentView v, UUID organizationId, String organizationName, String hotelCity,
                                    UUID reviewedBy, Instant approvalRevokedAt) {
            return of(v, organizationId, organizationName, hotelCity, reviewedBy, approvalRevokedAt, false);
        }

        static AdminDocumentView of(DocumentView v, UUID organizationId, String organizationName, String hotelCity,
                                    UUID reviewedBy, Instant approvalRevokedAt, boolean organizationDeleted) {
            return new AdminDocumentView(v.id(), v.type(), v.hotelId(), v.hotelName(), v.documentNumber(),
                    v.validUntil(), v.status(), v.rejectReason(), v.fileName(), v.contentType(), v.sizeBytes(),
                    v.createdAt(), v.reviewedAt(), organizationId, organizationName, hotelCity, reviewedBy,
                    approvalRevokedAt, organizationDeleted);
        }
    }

    public record RequirementView(HotelDocumentType type, UUID hotelId, String hotelName, RequirementState state,
                                  UUID documentId, String rejectReason) { }

    /** An organization holding a tax certificate with the asked number (contract 5.3). */
    public record NumberUsage(UUID organizationId, String organizationName) { }

    public record StatusView(boolean complete, List<RequirementView> requirements) { }

    public record HotelWithoutCertificate(UUID hotelId, String name, String city, UUID organizationId,
                                          String organizationName, String state) { }

    public record RejectRequest(String reason) { }

    public record CertificateNumber(String number) { }

    public record StoredFile(byte[] content, String contentType, String fileName) { }
}
