package com.waylo.busservice.service;

import com.waylo.busservice.client.AuthGateway;
import com.waylo.busservice.client.OrgInfo;
import com.waylo.busservice.config.BusSettings;
import com.waylo.busservice.domain.*;
import com.waylo.busservice.dto.BusDtos.AdminDocumentResponse;
import com.waylo.busservice.dto.BusDtos.DocumentResponse;
import com.waylo.busservice.exception.BusinessRuleException;
import com.waylo.busservice.exception.ResourceNotFoundException;
import com.waylo.busservice.repository.BusDocumentRepository;
import com.waylo.busservice.repository.BusRepository;
import com.waylo.busservice.rules.DocumentFiles;
import com.waylo.busservice.rules.TaxNumbers;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import com.waylo.busservice.exception.ApiException;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class DocumentService {

    public record StoredFile(byte[] content, String contentType, String fileName) { }

    /** Turkish text of BUS-COMPLIANCE-CONTRACT.md section 2.1, shown as is by the partner UI. */
    public static final String UNSCHEDULED_MESSAGE = "Tarifesiz taşımacılık belgesiyle bilet satılamaz.";

    private final AuthGateway auth;
    private final BusDocumentRepository documents;
    private final BusRepository buses;
        private final Clock clock;
        private final Path baseDir;
    private final com.waylo.busservice.event.OutboxWriter outbox;

    public DocumentService(AuthGateway auth, BusDocumentRepository documents, BusRepository buses,
                           Clock clock,
                           @Value("${waylo.bus.documents-dir:/data/bus-documents}") String baseDir,
                           com.waylo.busservice.event.OutboxWriter outbox) {
        this.outbox = outbox;
        this.auth = auth;
        this.documents = documents;
        this.buses = buses;
        this.clock = clock;
        this.baseDir = Path.of(baseDir);
    }

    @Transactional(readOnly = true)
    public List<DocumentResponse> list(UUID userId, UUID orgId) {
        auth.requireBusManager(userId, orgId);
        return documents.findByOrganizationIdOrderByCreatedAtDesc(orgId).stream().map(DocumentResponse::of).toList();
    }

    @Transactional
    public DocumentResponse upload(UUID userId, UUID orgId, MultipartFile file, DocumentType type,
                                   String documentNumber, LocalDate validUntil, UUID busId,
                                   AuthorizationType authorizationType, String authorizationNumber) {
        OrgInfo org = auth.requireBusManager(userId, orgId);
        if (file == null || file.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", "Uploaded file is empty");
        }
        if (file.getSize() > DocumentFiles.MAX_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "FILE_TOO_LARGE", "File exceeds the 10 MB limit");
        }
        byte[] content;
        try {
            content = file.getBytes();
        } catch (IOException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "UNREADABLE_FILE", "Uploaded file could not be read");
        }
        String contentType = DocumentFiles.detectContentType(content);
        if (documentNumber == null || documentNumber.isBlank() || documentNumber.length() > 100) {
            throw new BusinessRuleException("INVALID_DOCUMENT", "documentNumber is required (max 100 characters)");
        }
        if (type == DocumentType.TAX_CERTIFICATE && !TaxNumbers.valid(documentNumber)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_TAX_NUMBER", TaxNumbers.INVALID_MESSAGE);
        }
        if (type.isBusLevel()) {
            if (busId == null) {
                throw new BusinessRuleException("INVALID_DOCUMENT", "busId is required for " + type);
            }
            buses.findById(busId).filter(v -> v.organizationId.equals(orgId))
                    .orElseThrow(() -> new ResourceNotFoundException("Bus not found: " + busId));
        } else {
            if (busId != null) {
                throw new BusinessRuleException("INVALID_DOCUMENT", "busId must be empty for " + type);
            }
        }
        if (type.isValidUntilRequired() && validUntil == null) {
            throw new BusinessRuleException("INVALID_DOCUMENT", "validUntil is required for " + type);
        }
        String authNumber = null;
        if (type == DocumentType.TRANSPORT_AUTHORIZATION) {
            if (authorizationType == null) {
                throw new BusinessRuleException("INVALID_DOCUMENT", "authorizationType is required for " + type);
            }
            if (!authorizationType.scheduled()) {
                throw new BusinessRuleException("UNSCHEDULED_AUTHORIZATION", UNSCHEDULED_MESSAGE);
            }
            authNumber = authorizationNumber == null || authorizationNumber.isBlank()
                    ? documentNumber.trim() : authorizationNumber.trim();
            if (authNumber.length() > 100) {
                throw new BusinessRuleException("INVALID_DOCUMENT", "authorizationNumber is too long (max 100 characters)");
            }
        } else if (authorizationType != null) {
            throw new BusinessRuleException("INVALID_DOCUMENT", "authorizationType is only for TRANSPORT_AUTHORIZATION");
        }
        if (type == DocumentType.AGENCY_CONTRACT && !"application/pdf".equals(contentType)) {
            throw new BusinessRuleException("INVALID_DOCUMENT", "The agency contract must be a PDF");
        }

        BusDocument d = new BusDocument();
        d.id = UUID.randomUUID();
        d.organizationId = orgId;
        d.busId = busId;
        d.type = type;
        d.documentNumber = type == DocumentType.TAX_CERTIFICATE ? TaxNumbers.normalize(documentNumber) : documentNumber.trim();
        d.validUntil = validUntil;
        d.authorizationType = type == DocumentType.TRANSPORT_AUTHORIZATION ? authorizationType : null;
        d.authorizationNumber = authNumber;
        d.status = DocumentStatus.PENDING;
        d.fileName = DocumentFiles.sanitizeName(file.getOriginalFilename());
        d.contentType = contentType;
        d.sizeBytes = content.length;
        d.storageKey = UUID.randomUUID().toString();
        d.uploadedBy = userId;
        try {
            Files.createDirectories(baseDir);
            Files.write(baseDir.resolve(d.storageKey), content);
        } catch (IOException ex) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "STORAGE_UNAVAILABLE", "Document storage is unavailable");
        }
        return DocumentResponse.of(documents.save(d));
    }

    @Transactional(readOnly = true)
    public StoredFile partnerFile(UUID userId, UUID orgId, UUID id) {
        auth.requireBusManager(userId, orgId);
        BusDocument d = documents.findById(id).filter(x -> x.organizationId.equals(orgId))
                .orElseThrow(() -> new ResourceNotFoundException("Document not found: " + id));
        return read(d);
    }

    @Transactional(readOnly = true)
    public StoredFile adminFile(UUID id) {
        return read(documents.findById(id).orElseThrow(() -> new ResourceNotFoundException("Document not found: " + id)));
    }

    private StoredFile read(BusDocument d) {
        try {
            return new StoredFile(Files.readAllBytes(baseDir.resolve(d.storageKey)), d.contentType, d.fileName);
        } catch (IOException ex) {
            throw new ResourceNotFoundException("Document file is not available: " + d.id);
        }
    }

    // ---- admin ----

    /** Organization that holds a tax certificate with a given number (contract 5.3). */
    public record NumberUsage(UUID organizationId, String organizationName) { }

    /** Every organization with a TAX_CERTIFICATE of this number, any status. A warning source, never a block. */
    @Transactional(readOnly = true)
    public List<NumberUsage> numberUsage(String number) {
        String n = TaxNumbers.normalize(number);
        if (n.isEmpty()) return List.of();
        return documents.findByTypeAndDocumentNumber(DocumentType.TAX_CERTIFICATE, n).stream()
                .map(d -> d.organizationId).distinct()
                .map(orgId -> {
                    String name = null;
                    try {
                        name = auth.organization(orgId).name();
                    } catch (Exception e) {
                        // lookup fails -> name stays null
                    }
                    return new NumberUsage(orgId, name);
                }).toList();
    }

    @Transactional(readOnly = true)
    public List<AdminDocumentResponse> adminList(DocumentStatus status) {
        List<BusDocument> raw = status == null ? documents.findAllByOrderByCreatedAtDesc()
                : documents.findByStatusOrderByCreatedAt(status);
        return responses(raw);
    }

    /** One page (hog 01.01.2027): the same order as the full list, names and buses of the page in one call/query each. */
    public record AdminPage(List<AdminDocumentResponse> items, long total) { }

    @Transactional(readOnly = true)
    public AdminPage adminPage(DocumentStatus status, int page, int size) {
        var pageable = org.springframework.data.domain.PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100));
        var p = status == null ? documents.adminPage(pageable)
                : documents.findByStatus(status, pageable.withSort(org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "createdAt").and(org.springframework.data.domain.Sort.by("id"))));
        return new AdminPage(responses(p.getContent()), p.getTotalElements());
    }

    private List<AdminDocumentResponse> responses(List<BusDocument> raw) {
        Set<UUID> orgIds = raw.stream().map(d -> d.organizationId).collect(Collectors.toSet());
        Set<UUID> busIds = raw.stream().filter(d -> d.busId != null).map(d -> d.busId).collect(Collectors.toSet());
        // one auth call and one query for the whole list (it was one call per company and one query per bus)
        // w1: ids auth answered without are deleted organizations ("Silinmiş işletme"), not unknown ones
        com.waylo.busservice.client.OrgLookup<OrgInfo> lookup = orgIds.isEmpty()
                ? new com.waylo.busservice.client.OrgLookup<>(Map.of(), Set.of()) : auth.lookup(orgIds);
        Map<UUID, OrgInfo> orgCache = lookup.found();
        Map<UUID, String> busLabels = new HashMap<>();
        for (Bus v : busIds.isEmpty() ? List.<Bus>of() : buses.findAllById(busIds)) {
            busLabels.put(v.id, v.plateNumber + " " + v.brand + " " + v.model);
        }

        // Sort: PENDING first, then newest createdAt
        List<BusDocument> sorted = raw.stream()
                .sorted(Comparator.comparing((BusDocument d) -> d.status == DocumentStatus.PENDING ? 0 : 1)
                        .thenComparing(Comparator.comparing((BusDocument d) -> d.createdAt == null ? Instant.EPOCH : d.createdAt).reversed()))
                .toList();

        return sorted.stream().map(d -> {
            DocumentResponse dr = DocumentResponse.of(d);
            OrgInfo org = orgCache.get(d.organizationId);
            String orgName = org != null ? org.name() : null;
                        String busLabel = (d.busId != null && busLabels.containsKey(d.busId))
                    ? busLabels.get(d.busId) : null;
            return new AdminDocumentResponse(dr, orgName, busLabel, lookup.isGone(d.organizationId));
        }).toList();
    }

    @Transactional
    public DocumentResponse approve(UUID adminId, UUID id) {
        BusDocument d = reviewable(id, DocumentStatus.APPROVED);
        d.status = DocumentStatus.APPROVED;
        d.rejectReason = null;
        stamp(d, adminId);
        DocumentResponse r = DocumentResponse.of(documents.save(d));
        decided(d, true, false, null);
        return r;
    }

    @Transactional
    public DocumentResponse reject(UUID adminId, UUID id, String reason) {
        BusDocument d = reviewable(id, DocumentStatus.REJECTED);
        boolean revoked = d.status == DocumentStatus.APPROVED;
        d.status = DocumentStatus.REJECTED;
        d.rejectReason = reason.trim();
        stamp(d, adminId);
        DocumentResponse r = DocumentResponse.of(documents.save(d));
        decided(d, false, revoked, d.rejectReason);
        return r;
    }

    /** PERSONA-FIXES 6.1: the owners' mail, written in this decision's transaction; a reject after approval is "onayı geri alındı". */
    private void decided(BusDocument d, boolean approved, boolean revoked, String reason) {
        com.waylo.busservice.event.PartnerDecisionEvent.document(d.organizationId, documentLabel(d.type), approved, revoked, reason,
                "/partner/bus/documents").writeTo(outbox);
    }

    /** Labels as in frontend lib/bus.ts BUS_DOC_LABEL. */
    static String documentLabel(DocumentType type) {
        return switch (type) {
            case TRANSPORT_AUTHORIZATION -> "Yetki belgesi (D1/B1)";
            case TAX_CERTIFICATE -> "Vergi levhası";
            case AGENCY_CONTRACT -> "Acentelik sözleşmesi";
            case VEHICLE_REGISTRATION -> "Araç ruhsatı";
            case VEHICLE_CARD -> "Taşıt kartı";
            case TRAFFIC_INSURANCE -> "Zorunlu trafik sigortası";
            case SEAT_ACCIDENT_INSURANCE -> "Zorunlu koltuk ferdi kaza sigortası";
        };
    }

    private BusDocument reviewable(UUID id, DocumentStatus target) {
        BusDocument d = documents.findById(id).orElseThrow(() -> new ResourceNotFoundException("Document not found: " + id));
        if (d.status == target) {
            throw new com.waylo.busservice.exception.ConflictException("DOCUMENT_ALREADY_REVIEWED",
                    "Document was already reviewed");
        }
        return d;
    }

    private void stamp(BusDocument d, UUID adminId) {
        d.reviewedBy = adminId;
        d.reviewedAt = clock.instant();
    }
}
