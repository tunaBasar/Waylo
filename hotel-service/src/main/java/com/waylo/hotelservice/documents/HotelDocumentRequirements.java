package com.waylo.hotelservice.documents;

import com.waylo.hotelservice.documents.HotelDocumentDtos.RequirementView;
import com.waylo.hotelservice.exception.PublicationException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Requirement state per required (type, hotel) and the publication gate (contract sec. 1.2 and 1.5). */
@Component
public class HotelDocumentRequirements {

    public static final ZoneId ZONE = ZoneId.of("Europe/Istanbul");

    private final HotelDocumentRepository documents;
    private final Clock clock;

    public HotelDocumentRequirements(HotelDocumentRepository documents, Clock clock) {
        this.documents = documents;
        this.clock = clock;
    }

    public LocalDate today() {
        return LocalDate.now(clock.withZone(ZONE));
    }

    /**
     * State of one requirement. {@code rowsNewestFirst} holds only the rows of that requirement. The returned
     * view has null type, hotelId and hotelName: the caller fills them in.
     */
    public static RequirementView evaluate(List<HotelDocument> rowsNewestFirst, LocalDate today) {
        HotelDocument validApproved = null;
        boolean anyApproved = false;
        for (HotelDocument d : rowsNewestFirst) {
            if (d.status == HotelDocumentStatus.APPROVED) {
                anyApproved = true;
                if (validApproved == null && (d.validUntil == null || !d.validUntil.isBefore(today))) {
                    validApproved = d;
                }
            }
        }
        if (validApproved != null) {
            return new RequirementView(null, null, null, RequirementState.APPROVED, validApproved.id, null);
        }
        HotelDocument newest = rowsNewestFirst.isEmpty() ? null : rowsNewestFirst.get(0);
        if (newest != null && newest.status == HotelDocumentStatus.PENDING) {
            return new RequirementView(null, null, null, RequirementState.PENDING, newest.id, null);
        }
        if (anyApproved) {
            HotelDocument expired = rowsNewestFirst.stream()
                    .filter(d -> d.status == HotelDocumentStatus.APPROVED).findFirst().orElse(null);
            return new RequirementView(null, null, null, RequirementState.EXPIRED, expired.id, null);
        }
        if (newest != null && newest.status == HotelDocumentStatus.REJECTED) {
            return new RequirementView(null, null, null, RequirementState.REJECTED, newest.id, newest.rejectReason);
        }
        return new RequirementView(null, null, null, RequirementState.MISSING, null, null);
    }

    public static List<HotelDocument> taxRows(List<HotelDocument> all) {
        return all.stream().filter(d -> d.type == HotelDocumentType.TAX_CERTIFICATE).toList();
    }

    public static List<HotelDocument> tourismRows(List<HotelDocument> all, UUID hotelId) {
        return all.stream()
                .filter(d -> d.type == HotelDocumentType.TOURISM_CERTIFICATE && hotelId.equals(d.hotelId)).toList();
    }

    /** Publication gate: 409 DOCUMENTS_MISSING unless the organization tax certificate and the hotel tourism certificate are APPROVED. */
    @Transactional(readOnly = true)
    public void requireApproved(UUID organizationId, UUID hotelId) {
        List<HotelDocument> all = documents.findByOrganizationIdOrderByCreatedAtDesc(organizationId);
        LocalDate today = today();
        List<String> missing = new ArrayList<>();
        if (evaluate(taxRows(all), today).state() != RequirementState.APPROVED) {
            missing.add(HotelDocumentType.TAX_CERTIFICATE.name());
        }
        if (evaluate(tourismRows(all, hotelId), today).state() != RequirementState.APPROVED) {
            missing.add(HotelDocumentType.TOURISM_CERTIFICATE.name());
        }
        if (!missing.isEmpty()) {
            throw new PublicationException(409, "DOCUMENTS_MISSING",
                    "Required documents are not approved: " + String.join(", ", missing),
                    Map.of("missing", missing));
        }
    }
}
