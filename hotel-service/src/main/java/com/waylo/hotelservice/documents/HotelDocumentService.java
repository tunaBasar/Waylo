package com.waylo.hotelservice.documents;

import com.waylo.hotelservice.client.AuthAccessClient;
import com.waylo.hotelservice.client.OrgInfo;
import com.waylo.hotelservice.documents.HotelDocumentDtos.AdminDocumentView;
import com.waylo.hotelservice.documents.HotelDocumentDtos.CertificateNumber;
import com.waylo.hotelservice.documents.HotelDocumentDtos.DocumentView;
import com.waylo.hotelservice.documents.HotelDocumentDtos.RequirementView;
import com.waylo.hotelservice.documents.HotelDocumentDtos.StatusView;
import com.waylo.hotelservice.documents.HotelDocumentDtos.StoredFile;
import com.waylo.hotelservice.domain.Hotel;
import com.waylo.hotelservice.domain.PublicationStatus;
import com.waylo.hotelservice.exception.ConflictException;
import com.waylo.hotelservice.exception.PublicationException;
import com.waylo.hotelservice.exception.ResourceNotFoundException;
import com.waylo.hotelservice.repository.HotelRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Hotel onboarding documents (contract sec. 1). The partner guard runs in the controller before these methods. */
@Service
public class HotelDocumentService {

    private final HotelDocumentRepository documents;
    private final HotelRepository hotels;
    private final AuthAccessClient auth;
    private final HotelDocumentRequirements requirements;
    private final Clock clock;
    private final Path baseDir;
    private final com.waylo.hotelservice.event.OutboxWriter outbox;

    public HotelDocumentService(HotelDocumentRepository documents, HotelRepository hotels, AuthAccessClient auth,
                                HotelDocumentRequirements requirements, Clock clock,
                                @Value("${waylo.hotel.documents-dir:${HOTEL_DOCUMENTS_DIR:/data/hotel-documents}}") String baseDir,
                                com.waylo.hotelservice.event.OutboxWriter outbox) {
        this.outbox = outbox;
        this.documents = documents;
        this.hotels = hotels;
        this.auth = auth;
        this.requirements = requirements;
        this.clock = clock;
        this.baseDir = Path.of(baseDir);
    }

    // ---- partner

    @Transactional(readOnly = true)
    public List<DocumentView> list(UUID orgId) {
        List<HotelDocument> rows = documents.findByOrganizationIdOrderByCreatedAtDesc(orgId);
        Map<UUID, Hotel> byId = hotelsOf(rows);
        return rows.stream().map(d -> DocumentView.of(d, nameOf(byId, d))).toList();
    }

    @Transactional
    public DocumentView upload(UUID userId, UUID orgId, MultipartFile file, String type, String documentNumber,
                               LocalDate validUntil, UUID hotelId) {
        if (file == null || file.isEmpty()) {
            throw new PublicationException(400, "EMPTY_FILE", "Uploaded file is empty");
        }
        if (file.getSize() > HotelDocumentFiles.MAX_BYTES) {
            throw new PublicationException(413, "FILE_TOO_LARGE", "File exceeds the 10 MB limit");
        }
        byte[] content;
        try {
            content = file.getBytes();
        } catch (IOException e) {
            throw new PublicationException(400, "UNREADABLE_FILE", "Uploaded file could not be read");
        }
        String contentType = HotelDocumentFiles.detectContentType(content);
        HotelDocumentType docType = parseType(type);
        String number = documentNumber == null ? "" : documentNumber.trim();
        if (number.isEmpty() || number.length() > 100) {
            throw invalid("documentNumber is required (1 to 100 characters)");
        }
        Hotel hotel = null;
        if (docType.isHotelLevel()) {
            if (hotelId == null) {
                throw invalid("hotelId is required for " + docType);
            }
            hotel = hotels.findById(hotelId).filter(h -> orgId.equals(h.getOrganizationId()))
                    .orElseThrow(() -> new ResourceNotFoundException("Hotel", "id", hotelId));
        } else if (hotelId != null) {
            throw invalid("hotelId must be empty for " + docType);
        }
        if (docType == HotelDocumentType.TAX_CERTIFICATE) {
            if (!TaxNumbers.valid(number)) {
                throw new PublicationException(400, "INVALID_TAX_NUMBER", TaxNumbers.INVALID_MESSAGE);
            }
            number = TaxNumbers.normalize(number);
        }

        HotelDocument d = new HotelDocument();
        d.id = UUID.randomUUID();
        d.organizationId = orgId;
        d.hotelId = hotelId;
        d.type = docType;
        d.documentNumber = number;
        d.validUntil = validUntil;
        d.status = HotelDocumentStatus.PENDING;
        d.fileName = HotelDocumentFiles.sanitizeName(file.getOriginalFilename());
        d.contentType = contentType;
        d.sizeBytes = content.length;
        d.storageKey = UUID.randomUUID().toString();
        d.uploadedBy = userId;
        try {
            Files.createDirectories(baseDir);
            Files.write(baseDir.resolve(d.storageKey), content);
        } catch (IOException e) {
            throw new PublicationException(503, "STORAGE_UNAVAILABLE", "Document storage is unavailable");
        }
        return DocumentView.of(documents.saveAndFlush(d), hotel == null ? null : hotel.getName());
    }

    @Transactional(readOnly = true)
    public StoredFile partnerFile(UUID orgId, UUID id) {
        return read(documents.findByIdAndOrganizationId(id, orgId).orElseThrow(() -> notFound(id)));
    }

    @Transactional(readOnly = true)
    public StatusView status(UUID orgId) {
        List<HotelDocument> rows = documents.findByOrganizationIdOrderByCreatedAtDesc(orgId);
        LocalDate today = requirements.today();
        List<RequirementView> result = new ArrayList<>();
        RequirementView tax = HotelDocumentRequirements.evaluate(HotelDocumentRequirements.taxRows(rows), today);
        result.add(new RequirementView(HotelDocumentType.TAX_CERTIFICATE, null, null, tax.state(), tax.documentId(),
                tax.rejectReason()));
        hotels.findByOrganizationId(orgId).stream()
                .filter(h -> h.getPublicationStatus() != PublicationStatus.ARCHIVED)
                .sorted(Comparator.comparing(Hotel::getName, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)))
                .forEach(h -> {
                    RequirementView r = HotelDocumentRequirements.evaluate(
                            HotelDocumentRequirements.tourismRows(rows, h.getId()), today);
                    result.add(new RequirementView(HotelDocumentType.TOURISM_CERTIFICATE, h.getId(), h.getName(),
                            r.state(), r.documentId(), r.rejectReason()));
                });
        boolean complete = result.stream().allMatch(r -> r.state() == RequirementState.APPROVED);
        return new StatusView(complete, result);
    }

    // ---- public

    /** Number of the newest APPROVED, unexpired tourism certificate of the hotel, or null. The caller checked that the hotel is public. */
    @Transactional(readOnly = true)
    public CertificateNumber publicNumber(UUID hotelId) {
        LocalDate today = requirements.today();
        Optional<HotelDocument> valid = documents
                .findByHotelIdAndTypeAndStatusOrderByCreatedAtDesc(hotelId, HotelDocumentType.TOURISM_CERTIFICATE,
                        HotelDocumentStatus.APPROVED)
                .stream().filter(d -> d.validUntil == null || !d.validUntil.isBefore(today)).findFirst();
        return new CertificateNumber(valid.map(d -> d.documentNumber).orElse(null));
    }

    // ---- admin

    /** Every organization with a TAX_CERTIFICATE of this number, any status (contract 5.3, a warning only). */
    @Transactional(readOnly = true)
    public List<HotelDocumentDtos.NumberUsage> numberUsage(String number) {
        String n = TaxNumbers.normalize(number);
        if (n.isEmpty()) {
            return List.of();
        }
        return documents.findByTypeAndDocumentNumber(HotelDocumentType.TAX_CERTIFICATE, n).stream()
                .map(d -> d.organizationId).distinct()
                .map(orgId -> new HotelDocumentDtos.NumberUsage(orgId, orgName(orgId)))
                .toList();
    }

    private String orgName(UUID orgId) {
        try {
            OrgInfo info = auth.organization(orgId);
            return info == null ? null : info.name();
        } catch (RuntimeException e) {
            return null;
        }
    }

    @Transactional(readOnly = true)
    public List<AdminDocumentView> adminList(String status) {
        HotelDocumentStatus st;
        try {
            st = status == null || status.isBlank() ? HotelDocumentStatus.PENDING
                    : HotelDocumentStatus.valueOf(status.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw PublicationException.validation("status must be PENDING, APPROVED or REJECTED");
        }
        return adminViews(documents.findByStatusOrderByCreatedAtAsc(st));
    }

    /** One page of a status, oldest first like the full list (hog 01.01.2027). */
    public record AdminPage(List<AdminDocumentView> items, long total) { }

    @Transactional(readOnly = true)
    public AdminPage adminPage(String status, int page, int size) {
        HotelDocumentStatus st;
        try {
            st = status == null || status.isBlank() ? HotelDocumentStatus.PENDING : HotelDocumentStatus.valueOf(status.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw PublicationException.validation("status must be PENDING, APPROVED or REJECTED");
        }
        var p = documents.findByStatus(st, org.springframework.data.domain.PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100),
                org.springframework.data.domain.Sort.by("createdAt", "id")));
        return new AdminPage(adminViews(p.getContent()), p.getTotalElements());
    }

    /** Hotels in one query and organization names in one auth call for the whole list (it was one call per company). */
    private List<AdminDocumentView> adminViews(List<HotelDocument> rows) {
        Map<UUID, Hotel> byId = hotelsOf(rows);
        Map<UUID, String> orgNames = new HashMap<>();
        List<UUID> orgIds = rows.stream().map(d -> d.organizationId).distinct().toList();
        for (int i = 0; i < orgIds.size(); i += 500) {
            try {
                List<OrgInfo> part = auth.organizations(orgIds.subList(i, Math.min(i + 500, orgIds.size())));
                if (part != null) for (OrgInfo info : part) if (info != null && info.id() != null) orgNames.put(info.id(), info.name());
            } catch (RuntimeException e) {
                break; // auth cannot answer: the list still works, the names are null
            }
        }
        return rows.stream().map(d -> {
            Hotel h = d.hotelId == null ? null : byId.get(d.hotelId);
            return AdminDocumentView.of(DocumentView.of(d, nameOf(byId, d)), d.organizationId,
                    orgNames.get(d.organizationId), h == null ? null : h.getCity(), d.reviewedBy, d.approvalRevokedAt);
        }).toList();
    }

    /** PUBLISHED hotels without an APPROVED, unexpired TOURISM_CERTIFICATE, sorted by organization name then hotel name. */
    @Transactional(readOnly = true)
    public List<HotelDocumentDtos.HotelWithoutCertificate> hotelsWithoutCertificate() {
        LocalDate today = requirements.today();
        java.util.Set<UUID> covered = documents
                .findByTypeAndStatus(HotelDocumentType.TOURISM_CERTIFICATE, HotelDocumentStatus.APPROVED).stream()
                .filter(d -> d.hotelId != null && (d.validUntil == null || !d.validUntil.isBefore(today)))
                .map(d -> d.hotelId).collect(Collectors.toSet());
        java.util.Set<UUID> expired = documents
                .findByTypeAndStatus(HotelDocumentType.TOURISM_CERTIFICATE, HotelDocumentStatus.APPROVED).stream()
                .filter(d -> d.hotelId != null && d.validUntil != null && d.validUntil.isBefore(today))
                .map(d -> d.hotelId).collect(Collectors.toSet());
        List<Hotel> missing = hotels.findByPublicationStatus(PublicationStatus.PUBLISHED).stream()
                .filter(h -> !covered.contains(h.getId())).toList();
        Map<UUID, String> orgNames = new HashMap<>();
        for (UUID orgId : missing.stream().map(Hotel::getOrganizationId).distinct().toList()) {
            String name = null;
            try {
                OrgInfo info = auth.organization(orgId);
                name = info == null ? null : info.name();
            } catch (RuntimeException e) {
                // auth cannot answer: the name is null
            }
            orgNames.put(orgId, name);
        }
        Comparator<String> byText = Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER);
        return missing.stream()
                .map(h -> new HotelDocumentDtos.HotelWithoutCertificate(h.getId(), h.getName(), h.getCity(),
                        h.getOrganizationId(), orgNames.get(h.getOrganizationId()),
                        expired.contains(h.getId()) ? "EXPIRED" : "MISSING"))
                .sorted(Comparator.comparing(HotelDocumentDtos.HotelWithoutCertificate::organizationName, byText)
                        .thenComparing(HotelDocumentDtos.HotelWithoutCertificate::name, byText))
                .toList();
    }

    @Transactional(readOnly = true)
    public StoredFile adminFile(UUID id) {
        return read(documents.findById(id).orElseThrow(() -> notFound(id)));
    }

    @Transactional
    public DocumentView approve(UUID adminId, UUID id) {
        HotelDocument d = reviewable(id);
        d.status = HotelDocumentStatus.APPROVED;
        d.rejectReason = null;
        stamp(d, adminId);
        DocumentView v = view(documents.saveAndFlush(d));
        decided(d, true, false, null);
        return v;
    }

    @Transactional
    public DocumentView reject(UUID adminId, UUID id, String reason) {
        String cleaned = reason == null ? "" : reason.trim();
        if (cleaned.isEmpty() || cleaned.length() > 500) {
            throw PublicationException.validation("reason is required (1 to 500 characters)");
        }
        // contract 5.7: an APPROVED document can be taken back, the catalogue then treats it as never approved
        HotelDocument d = documents.findById(id).orElseThrow(() -> notFound(id));
        boolean revoked = d.status == HotelDocumentStatus.APPROVED;
        if (revoked) {
            d.approvalRevokedAt = clock.instant();
        } else if (d.status != HotelDocumentStatus.PENDING) {
            throw new ConflictException("DOCUMENT_ALREADY_REVIEWED", "Document was already reviewed");
        }
        d.status = HotelDocumentStatus.REJECTED;
        d.rejectReason = cleaned;
        stamp(d, adminId);
        DocumentView v = view(documents.saveAndFlush(d));
        decided(d, false, revoked, cleaned);
        return v;
    }

    /** PERSONA-FIXES 6.1: the owners' mail, written in this decision's transaction. Labels as in frontend lib/hotel-documents.ts. */
    private void decided(HotelDocument d, boolean approved, boolean revoked, String reason) {
        String name = d.type == HotelDocumentType.TOURISM_CERTIFICATE ? "Turizm işletmesi belgesi" : "Vergi levhası";
        com.waylo.hotelservice.event.PartnerDecisionEvent.document(d.organizationId, name, approved, revoked, reason,
                "/partner/documents").writeTo(outbox);
    }

    // ---- helpers

    private HotelDocument reviewable(UUID id) {
        HotelDocument d = documents.findById(id).orElseThrow(() -> notFound(id));
        if (d.status != HotelDocumentStatus.PENDING) {
            throw new ConflictException("DOCUMENT_ALREADY_REVIEWED", "Document was already reviewed");
        }
        return d;
    }

    private void stamp(HotelDocument d, UUID adminId) {
        d.reviewedBy = adminId;
        d.reviewedAt = clock.instant();
    }

    private DocumentView view(HotelDocument d) {
        String name = d.hotelId == null ? null : hotels.findById(d.hotelId).map(Hotel::getName).orElse(null);
        return DocumentView.of(d, name);
    }

    private Map<UUID, Hotel> hotelsOf(List<HotelDocument> rows) {
        List<UUID> ids = rows.stream().map(d -> d.hotelId).filter(x -> x != null).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        return hotels.findAllById(ids).stream().collect(Collectors.toMap(Hotel::getId, Function.identity()));
    }

    private static String nameOf(Map<UUID, Hotel> byId, HotelDocument d) {
        Hotel h = d.hotelId == null ? null : byId.get(d.hotelId);
        return h == null ? null : h.getName();
    }

    private StoredFile read(HotelDocument d) {
        try {
            return new StoredFile(Files.readAllBytes(baseDir.resolve(d.storageKey)), d.contentType, d.fileName);
        } catch (IOException e) {
            throw new ResourceNotFoundException("DocumentFile", "id", d.id);
        }
    }

    private static HotelDocumentType parseType(String type) {
        try {
            return HotelDocumentType.valueOf(type == null ? "" : type.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw invalid("type must be TAX_CERTIFICATE or TOURISM_CERTIFICATE");
        }
    }

    private static PublicationException invalid(String message) {
        return new PublicationException(400, "INVALID_DOCUMENT", message);
    }

    private static ResourceNotFoundException notFound(UUID id) {
        return new ResourceNotFoundException("Document", "id", id);
    }
}
