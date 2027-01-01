package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.client.OrgInfo;
import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.*;
import com.waylo.carrentalservice.dto.CarDtos.AdminDocumentResponse;
import com.waylo.carrentalservice.dto.CarDtos.DocumentResponse;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import com.waylo.carrentalservice.exception.ResourceNotFoundException;
import com.waylo.carrentalservice.repository.BranchRepository;
import com.waylo.carrentalservice.repository.CarDocumentRepository;
import com.waylo.carrentalservice.repository.VehicleRepository;
import com.waylo.carrentalservice.rules.DocumentFiles;
import com.waylo.carrentalservice.rules.TaxNumbers;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import com.waylo.carrentalservice.exception.ApiException;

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

    private final AuthGateway auth;
    private final CarDocumentRepository documents;
    private final VehicleRepository vehicles;
    private final BranchRepository branches;
    private final Clock clock;
    private final CarSettings settings;
    private final Path baseDir;
    private final com.waylo.carrentalservice.event.OutboxWriter outbox;

    public DocumentService(AuthGateway auth, CarDocumentRepository documents, VehicleRepository vehicles,
                           BranchRepository branches, Clock clock, CarSettings settings,
                           @Value("${waylo.car.documents-dir:/data/car-documents}") String baseDir,
                           com.waylo.carrentalservice.event.OutboxWriter outbox) {
        this.outbox = outbox;
        this.auth = auth;
        this.documents = documents;
        this.vehicles = vehicles;
        this.branches = branches;
        this.clock = clock;
        this.settings = settings;
        this.baseDir = Path.of(baseDir);
    }

    @Transactional(readOnly = true)
    public List<DocumentResponse> list(UUID userId, UUID orgId) {
        auth.requireFleetManager(userId, orgId);
        return documents.findByOrganizationIdOrderByCreatedAtDesc(orgId).stream().map(DocumentResponse::of).toList();
    }

    @Transactional
    public DocumentResponse upload(UUID userId, UUID orgId, MultipartFile file, DocumentType type,
                                   String documentNumber, LocalDate validUntil, UUID vehicleId) {
        OrgInfo org = auth.requireFleetManager(userId, orgId);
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
        if (type.isVehicleLevel()) {
            if (vehicleId == null) {
                throw new BusinessRuleException("INVALID_DOCUMENT", "vehicleId is required for " + type);
            }
            vehicles.findById(vehicleId).filter(v -> v.organizationId.equals(orgId))
                    .orElseThrow(() -> new ResourceNotFoundException("Vehicle not found: " + vehicleId));
        } else {
            if (vehicleId != null) {
                throw new BusinessRuleException("INVALID_DOCUMENT", "vehicleId must be empty for " + type);
            }
            if (type != DocumentType.TAX_CERTIFICATE || org.individual()) {
                if (!DocumentType.requiredForOrganization(org.legalType()).contains(type)) {
                    throw new BusinessRuleException("DOCUMENT_TYPE_NOT_ALLOWED",
                            type + " is not allowed for a " + org.legalType() + " organization");
                }
            }
        }
        if (type.isValidUntilRequired() && validUntil == null) {
            throw new BusinessRuleException("INVALID_DOCUMENT", "validUntil is required for " + type);
        }

        CarDocument d = new CarDocument();
        d.id = UUID.randomUUID();
        d.organizationId = orgId;
        d.vehicleId = vehicleId;
        d.type = type;
        d.documentNumber = type == DocumentType.TAX_CERTIFICATE ? TaxNumbers.normalize(documentNumber) : documentNumber.trim();
        d.validUntil = validUntil;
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
        auth.requireFleetManager(userId, orgId);
        CarDocument d = documents.findById(id).filter(x -> x.organizationId.equals(orgId))
                .orElseThrow(() -> new ResourceNotFoundException("Document not found: " + id));
        return read(d);
    }

    @Transactional(readOnly = true)
    public StoredFile adminFile(UUID id) {
        return read(documents.findById(id).orElseThrow(() -> new ResourceNotFoundException("Document not found: " + id)));
    }

    private StoredFile read(CarDocument d) {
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
        LocalDate today = LocalDate.now(clock.withZone(CarSettings.ZONE));

        // Collect distinct org IDs and vehicle IDs for batch lookup
        List<CarDocument> raw = status == null ? documents.findAllByOrderByCreatedAtDesc()
                : documents.findByStatusOrderByCreatedAt(status);
        return responses(raw);
    }

    /** One page (hog 01.01.2027): the same order as the full list, names and vehicles of the page in one call/query each. */
    public record AdminPage(List<AdminDocumentResponse> items, long total) { }

    @Transactional(readOnly = true)
    public AdminPage adminPage(DocumentStatus status, int page, int size) {
        var pageable = org.springframework.data.domain.PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100));
        var p = status == null ? documents.adminPage(pageable)
                : documents.findByStatus(status, pageable.withSort(org.springframework.data.domain.Sort.by(
                        org.springframework.data.domain.Sort.Direction.DESC, "createdAt").and(org.springframework.data.domain.Sort.by("id"))));
        return new AdminPage(responses(p.getContent()), p.getTotalElements());
    }

    private List<AdminDocumentResponse> responses(List<CarDocument> raw) {
        Set<UUID> orgIds = raw.stream().map(d -> d.organizationId).collect(Collectors.toSet());
        Set<UUID> vehicleIds = raw.stream().filter(d -> d.vehicleId != null).map(d -> d.vehicleId).collect(Collectors.toSet());
        // one auth call and one query for the whole list (it was one call per company and one query per vehicle)
        // w1: ids auth answered without are deleted organizations ("Silinmiş işletme"), not unknown ones
        com.waylo.carrentalservice.client.OrgLookup<OrgInfo> lookup = orgIds.isEmpty()
                ? new com.waylo.carrentalservice.client.OrgLookup<>(Map.of(), Set.of()) : auth.lookup(orgIds);
        Map<UUID, OrgInfo> orgCache = lookup.found();
        Map<UUID, String> vehicleLabels = new HashMap<>();
        for (var v : vehicleIds.isEmpty() ? List.<com.waylo.carrentalservice.domain.Vehicle>of() : vehicles.findAllById(vehicleIds)) {
            vehicleLabels.put(v.id, v.plateNumber + " " + v.brand + " " + v.model);
        }

        // Sort: PENDING first, then newest createdAt
        List<CarDocument> sorted = raw.stream()
                .sorted(Comparator.comparing((CarDocument d) -> d.status == DocumentStatus.PENDING ? 0 : 1)
                        .thenComparing(Comparator.comparing((CarDocument d) -> d.createdAt == null ? Instant.EPOCH : d.createdAt).reversed()))
                .toList();

        return sorted.stream().map(d -> {
            DocumentResponse dr = DocumentResponse.of(d);
            OrgInfo org = orgCache.get(d.organizationId);
            String orgName = org != null ? org.name() : null;
            String legalType = org != null ? org.legalType() : null;
            String vehicleLabel = (d.vehicleId != null && vehicleLabels.containsKey(d.vehicleId))
                    ? vehicleLabels.get(d.vehicleId) : null;
            return AdminDocumentResponse.of(dr, orgName, legalType, vehicleLabel, lookup.isGone(d.organizationId));
        }).toList();
    }

    @Transactional
    public DocumentResponse approve(UUID adminId, UUID id) {
        CarDocument d = reviewable(id, DocumentStatus.APPROVED);
        d.status = DocumentStatus.APPROVED;
        d.rejectReason = null;
        stamp(d, adminId);
        DocumentResponse r = DocumentResponse.of(documents.save(d));
        decided(d, true, false, null);
        return r;
    }

    @Transactional
    public DocumentResponse reject(UUID adminId, UUID id, String reason) {
        CarDocument d = reviewable(id, DocumentStatus.REJECTED);
        boolean revoked = d.status == DocumentStatus.APPROVED;
        d.status = DocumentStatus.REJECTED;
        d.rejectReason = reason.trim();
        stamp(d, adminId);
        DocumentResponse r = DocumentResponse.of(documents.save(d));
        decided(d, false, revoked, d.rejectReason);
        return r;
    }

    /** PERSONA-FIXES 6.1: the owners' mail, written in this decision's transaction; a reject after approval is "onayı geri alındı". */
    private void decided(CarDocument d, boolean approved, boolean revoked, String reason) {
        com.waylo.carrentalservice.event.PartnerDecisionEvent.document(d.organizationId, documentLabel(d.type), approved, revoked, reason,
                "/partner/car/documents").writeTo(outbox);
    }

    /** Labels as in frontend lib/partner-car.ts. */
    static String documentLabel(DocumentType type) {
        return switch (type) {
            case RENTAL_AUTHORIZATION -> "Araç kiralama yetki belgesi";
            case TAX_CERTIFICATE -> "Vergi levhası";
            case IDENTITY_DOCUMENT -> "Nüfus cüzdanı / kimlik";
            case VEHICLE_REGISTRATION -> "Araç ruhsatı";
            case RENTAL_INSURANCE -> "Araç kiralama sigortası (kasko)";
            case TRAFFIC_INSURANCE -> "Zorunlu trafik sigortası";
        };
    }

    private CarDocument reviewable(UUID id, DocumentStatus target) {
        CarDocument d = documents.findById(id).orElseThrow(() -> new ResourceNotFoundException("Document not found: " + id));
        if (d.status == target) {
            throw new com.waylo.carrentalservice.exception.ConflictException("DOCUMENT_ALREADY_REVIEWED",
                    "Document was already reviewed");
        }
        return d;
    }

    private void stamp(CarDocument d, UUID adminId) {
        d.reviewedBy = adminId;
        d.reviewedAt = clock.instant();
    }
}
