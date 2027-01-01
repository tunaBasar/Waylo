package com.waylo.packagebookingservice.tour;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 8.1 and 8.2: agency documents (TÜRSAB belgesi, vergi levhası) and tour cover photos, stored
 * as files like car documents (car-rental DocumentService) and reviewed by an admin. Documents: PDF, JPEG or PNG; photos:
 * JPEG, PNG or WebP; checked by magic bytes, at most 10 MB. A photo is public only when APPROVED and its tour PUBLISHED.
 */
@Service
public class TourFileService {

    public record StoredFile(byte[] content, String contentType, String fileName) { }

    static final long MAX_BYTES = 10L * 1024 * 1024;
    static final int MAX_PHOTOS = 12;

    private final AgencyDocumentRepository documents;
    private final TourPhotoRepository photos;
    private final TourRepository tours;
    private final TourService tourService;
    private final Clock clock;
    private final Path baseDir;
    private final com.waylo.packagebookingservice.event.OutboxWriter outbox;

    public TourFileService(AgencyDocumentRepository documents, TourPhotoRepository photos, TourRepository tours,
                           TourService tourService, Clock clock,
                           @Value("${waylo.tour.files-dir:/data/tour-files}") String baseDir,
                           com.waylo.packagebookingservice.event.OutboxWriter outbox) {
        this.outbox = outbox;
        this.documents = documents;
        this.photos = photos;
        this.tours = tours;
        this.tourService = tourService;
        this.clock = clock;
        this.baseDir = Path.of(baseDir);
    }

    // ---- agency documents ----

    @Transactional(readOnly = true)
    public List<TourDtos.Document> listDocuments(UUID userId, UUID orgId) {
        tourService.requireTourManage(userId, orgId);
        return documents.findByOrganizationIdOrderByCreatedAtDesc(orgId).stream().map(TourFileService::document).toList();
    }

    @Transactional
    public TourDtos.Document uploadDocument(UUID userId, UUID orgId, MultipartFile file, String type, String number,
                                            LocalDate validUntil) {
        return uploadDocument(userId, orgId, file, type, number, validUntil, null, null);
    }

    /** insurer and validFrom: PACKAGE_TOUR_INSURANCE only (TOUR-TRUST-CONTRACT 1), required there with validUntil. */
    @Transactional
    public TourDtos.Document uploadDocument(UUID userId, UUID orgId, MultipartFile file, String type, String number,
                                            LocalDate validUntil, String insurer, LocalDate validFrom) {
        tourService.requireTourManage(userId, orgId);
        AgencyDocument.Type t;
        try {
            t = AgencyDocument.Type.valueOf(type == null ? "" : type.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw TourException.invalid("type", "type must be TURSAB_CERTIFICATE, TAX_CERTIFICATE or PACKAGE_TOUR_INSURANCE");
        }
        String ins = insurer == null ? "" : insurer.trim();
        if (t == AgencyDocument.Type.PACKAGE_TOUR_INSURANCE) {
            if (ins.length() < 2 || ins.length() > 120) throw TourException.invalid("insurer", "Sigorta şirketinin adını yazın.");
            if (validFrom == null) throw TourException.invalid("validFrom", "Poliçenin başlangıç tarihini girin.");
            if (validUntil == null) throw TourException.invalid("validUntil", "Poliçenin bitiş tarihini girin.");
            if (validUntil.isBefore(validFrom)) throw TourException.invalid("validUntil", "Bitiş tarihi başlangıçtan önce olamaz.");
            if (validUntil.isBefore(LocalDate.now(clock.withZone(TourService.ISTANBUL)))) {
                throw TourException.invalid("validUntil", "Süresi dolmuş bir poliçe yüklenemez.");
            }
        }
        String n = number == null ? "" : number.trim();
        if (n.isEmpty() || n.length() > 100) throw TourException.invalid("documentNumber", "documentNumber is required (max 100 characters)");
        if (t == AgencyDocument.Type.TAX_CERTIFICATE && !n.replace(" ", "").matches("[0-9]{10,11}")) {
            throw new TourException(400, "INVALID_TAX_NUMBER", "Vergi numarası 10, T.C. kimlik numarası 11 haneli olmalıdır.");
        }
        if (t == AgencyDocument.Type.TURSAB_CERTIFICATE && !n.matches("[0-9A-Za-z/ -]{2,20}")) {
            throw TourException.invalid("documentNumber", "TÜRSAB belge numarası geçersiz");
        }
        byte[] content = read(file);
        String contentType = detect(content, true);
        AgencyDocument d = new AgencyDocument();
        d.id = UUID.randomUUID();
        d.organizationId = orgId;
        d.type = t;
        d.documentNumber = t == AgencyDocument.Type.TAX_CERTIFICATE ? n.replace(" ", "") : n;
        d.validUntil = validUntil;
        if (t == AgencyDocument.Type.PACKAGE_TOUR_INSURANCE) {
            d.insurer = ins;
            d.validFrom = validFrom;
        }
        d.status = AgencyDocument.Status.PENDING;
        d.fileName = sanitizeName(file.getOriginalFilename());
        d.contentType = contentType;
        d.sizeBytes = content.length;
        d.storageKey = UUID.randomUUID().toString();
        d.uploadedBy = userId;
        d.createdAt = Instant.now(clock);
        write(d.storageKey, content);
        return document(documents.save(d));
    }

    @Transactional(readOnly = true)
    public StoredFile partnerDocumentFile(UUID userId, UUID orgId, UUID id) {
        tourService.requireTourManage(userId, orgId);
        AgencyDocument d = documents.findById(id).filter(x -> x.organizationId.equals(orgId))
                .orElseThrow(() -> new TourException(404, "DOCUMENT_NOT_FOUND", "Document not found"));
        return new StoredFile(load(d.storageKey), d.contentType, d.fileName);
    }

    @Transactional(readOnly = true)
    public List<TourDtos.Document> adminDocuments(String role, String status) {
        TourService.requireAdmin(role);
        if (status == null || status.isBlank()) return documents.findAllByOrderByCreatedAtDesc().stream().map(TourFileService::document).toList();
        AgencyDocument.Status s;
        try {
            s = AgencyDocument.Status.valueOf(status.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw TourException.invalid("status", "status must be PENDING, APPROVED or REJECTED");
        }
        return documents.findByStatusOrderByCreatedAtAsc(s).stream().map(TourFileService::document).toList();
    }

    @Transactional(readOnly = true)
    public StoredFile adminDocumentFile(String role, UUID id) {
        TourService.requireAdmin(role);
        AgencyDocument d = documents.findById(id).orElseThrow(() -> new TourException(404, "DOCUMENT_NOT_FOUND", "Document not found"));
        return new StoredFile(load(d.storageKey), d.contentType, d.fileName);
    }

    @Transactional
    public TourDtos.Document reviewDocument(String role, UUID adminId, UUID id, boolean approve, String reason) {
        TourService.requireAdmin(role);
        AgencyDocument d = documents.findById(id).orElseThrow(() -> new TourException(404, "DOCUMENT_NOT_FOUND", "Document not found"));
        // like bus and car (DocumentService.reviewable): a pending document is decided, an approved one can be taken back
        // (a cancelled TÜRSAB licence stops list, detail and hold at once: TourService.validTursab)
        boolean revoked = !approve && d.status == AgencyDocument.Status.APPROVED;
        if (d.status != AgencyDocument.Status.PENDING && !revoked) {
            throw TourException.state(approve ? "Only a pending document can be approved"
                    : "Only a pending or approved document can be rejected");
        }
        if (!approve) {
            String r = reason == null ? "" : reason.trim();
            if (r.length() < 5 || r.length() > 500) throw TourException.invalid("reason", "Reason must be 5 to 500 characters");
            d.rejectReason = r;
        }
        d.status = approve ? AgencyDocument.Status.APPROVED : AgencyDocument.Status.REJECTED;
        d.reviewedBy = adminId;
        d.reviewedAt = Instant.now(clock);
        TourDtos.Document out = document(documents.save(d));
        new com.waylo.packagebookingservice.event.PartnerDecisionEvent(d.organizationId, "DOCUMENT", documentLabel(d.type),
                approve ? "APPROVED" : "REJECTED", approve ? null : d.rejectReason, "/partner/tour/documents", revoked).writeTo(outbox);
        return out;
    }

    /** Labels as on the partner documents page. */
    static String documentLabel(AgencyDocument.Type type) {
        return switch (type) {
            case TURSAB_CERTIFICATE -> "TÜRSAB belgesi";
            case TAX_CERTIFICATE -> "Vergi levhası";
            case PACKAGE_TOUR_INSURANCE -> "Zorunlu paket tur sigortası";
        };
    }

    // ---- tour photos ----

    @Transactional
    public TourDtos.Photo uploadPhoto(UUID userId, UUID orgId, UUID tourId, MultipartFile file, String credit) {
        tourService.requireTourManage(userId, orgId);
        Tour t = tourService.ownedBy(orgId, tourId);
        if (t.status != Tour.Status.DRAFT && t.status != Tour.Status.REJECTED) {
            throw new TourException(409, "TOUR_NOT_EDITABLE", "Photos can be changed on a draft or returned tour");
        }
        long count = photos.countByTourId(tourId);
        if (count >= MAX_PHOTOS) throw new TourException(409, "TOUR_LIMIT", "At most " + MAX_PHOTOS + " photos per tour");
        byte[] content = read(file);
        TourPhoto p = new TourPhoto();
        p.id = UUID.randomUUID();
        p.tourId = tourId;
        p.position = (short) count;
        p.contentType = detect(content, false);
        content = TourPhotoMetadata.strip(content, p.contentType); // an approved photo is public: no GPS or camera data
        p.sizeBytes = content.length;
        p.storageKey = UUID.randomUUID().toString();
        p.reviewStatus = TourPhoto.Review.PENDING;
        String c = credit == null ? null : credit.trim();
        if (c != null && c.length() > 300) throw TourException.invalid("credit", "credit must be at most 300 characters");
        p.credit = c == null || c.isEmpty() ? null : c;
        p.createdAt = Instant.now(clock);
        write(p.storageKey, content);
        photos.save(p);
        return new TourDtos.Photo(p.id, p.position, p.reviewStatus.name(), null,
                "/api/partner/organizations/" + orgId + "/tours/" + tourId + "/photos/" + p.id);
    }

    @Transactional
    public void deletePhoto(UUID userId, UUID orgId, UUID tourId, UUID photoId) {
        tourService.requireTourManage(userId, orgId);
        Tour t = tourService.ownedBy(orgId, tourId);
        if (t.status != Tour.Status.DRAFT && t.status != Tour.Status.REJECTED) {
            throw new TourException(409, "TOUR_NOT_EDITABLE", "Photos can be changed on a draft or returned tour");
        }
        photos.delete(photoOf(tourId, photoId));
    }

    @Transactional(readOnly = true)
    public StoredFile partnerPhoto(UUID userId, UUID orgId, UUID tourId, UUID photoId) {
        tourService.requireTourManage(userId, orgId);
        tourService.ownedBy(orgId, tourId);
        TourPhoto p = photoOf(tourId, photoId);
        return new StoredFile(load(p.storageKey), p.contentType, null);
    }

    /** Public: APPROVED photo of a PUBLISHED tour, else 404. */
    @Transactional(readOnly = true)
    public StoredFile publicPhoto(UUID tourId, UUID photoId) {
        Tour t = tours.findById(tourId).filter(x -> x.status == Tour.Status.PUBLISHED).orElseThrow(TourException::notFound);
        TourPhoto p = photoOf(t.id, photoId);
        if (p.reviewStatus != TourPhoto.Review.APPROVED) throw new TourException(404, "PHOTO_NOT_FOUND", "Photo not found");
        return new StoredFile(load(p.storageKey), p.contentType, null);
    }

    @Transactional(readOnly = true)
    public StoredFile adminPhoto(String role, UUID photoId) {
        TourService.requireAdmin(role);
        TourPhoto p = photos.findById(photoId).orElseThrow(() -> new TourException(404, "PHOTO_NOT_FOUND", "Photo not found"));
        return new StoredFile(load(p.storageKey), p.contentType, null);
    }

    @Transactional
    public TourDtos.Photo reviewPhoto(String role, UUID photoId, boolean approve, String reason) {
        TourService.requireAdmin(role);
        TourPhoto p = photos.findById(photoId).orElseThrow(() -> new TourException(404, "PHOTO_NOT_FOUND", "Photo not found"));
        if (!approve) {
            String r = reason == null ? "" : reason.trim();
            if (r.length() < 5 || r.length() > 500) throw TourException.invalid("reason", "Reason must be 5 to 500 characters");
            p.rejectReason = r;
        } else {
            p.rejectReason = null;
        }
        p.reviewStatus = approve ? TourPhoto.Review.APPROVED : TourPhoto.Review.REJECTED;
        photos.save(p);
        // only a refused photo is mailed; approved photos are covered by the tour's own decision mail
        Tour t = approve ? null : tours.findById(p.tourId).orElse(null);
        if (t != null) {
            new com.waylo.packagebookingservice.event.PartnerDecisionEvent(t.organizationId, "TOUR_PHOTO", t.title,
                    approve ? "APPROVED" : "REJECTED", p.rejectReason, "/partner/tour/" + t.id, false).writeTo(outbox);
        }
        return new TourDtos.Photo(p.id, p.position, p.reviewStatus.name(), p.rejectReason, "/api/admin/tours/photos/" + p.id);
    }

    // ---- helpers ----

    private TourPhoto photoOf(UUID tourId, UUID photoId) {
        return photos.findById(photoId).filter(p -> p.tourId.equals(tourId))
                .orElseThrow(() -> new TourException(404, "PHOTO_NOT_FOUND", "Photo not found"));
    }

    static TourDtos.Document document(AgencyDocument d) {
        return new TourDtos.Document(d.id, d.organizationId, d.type.name(), d.documentNumber, d.validUntil, d.status.name(),
                d.rejectReason, d.fileName, d.createdAt, d.insurer, d.validFrom);
    }

    private static byte[] read(MultipartFile file) {
        if (file == null || file.isEmpty()) throw new TourException(400, "EMPTY_FILE", "Uploaded file is empty");
        if (file.getSize() > MAX_BYTES) throw new TourException(413, "FILE_TOO_LARGE", "File exceeds the 10 MB limit");
        try {
            return file.getBytes();
        } catch (IOException e) {
            throw new TourException(400, "UNREADABLE_FILE", "Uploaded file could not be read");
        }
    }

    /** Magic bytes: PDF (documents only), PNG, JPEG, WebP (photos only). */
    static String detect(byte[] c, boolean document) {
        if (c.length == 0) throw new TourException(400, "EMPTY_FILE", "Uploaded file is empty");
        if (c.length > MAX_BYTES) throw new TourException(413, "FILE_TOO_LARGE", "File exceeds the 10 MB limit");
        if (starts(c, 0x89, 0x50, 0x4E, 0x47)) return "image/png";
        if (starts(c, 0xFF, 0xD8, 0xFF)) return "image/jpeg";
        if (document && starts(c, 0x25, 0x50, 0x44, 0x46)) return "application/pdf";
        if (!document && c.length > 12 && starts(c, 0x52, 0x49, 0x46, 0x46)
                && c[8] == 'W' && c[9] == 'E' && c[10] == 'B' && c[11] == 'P') return "image/webp";
        throw new TourException(415, "UNSUPPORTED_FILE_TYPE",
                document ? "Only PDF, JPEG and PNG files are accepted" : "Only JPEG, PNG and WebP photos are accepted");
    }

    private static boolean starts(byte[] c, int... magic) {
        if (c.length < magic.length) return false;
        for (int i = 0; i < magic.length; i++) if ((c[i] & 0xFF) != magic[i]) return false;
        return true;
    }

    static String sanitizeName(String original) {
        String name = original == null ? "" : original;
        name = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
        name = name.replaceAll("[\\p{Cntrl}\"<>:|?*]", "_").trim();
        if (name.isEmpty()) name = "document";
        return name.length() > 200 ? name.substring(name.length() - 200) : name;
    }

    private void write(String key, byte[] content) {
        try {
            Files.createDirectories(baseDir);
            Files.write(baseDir.resolve(key), content);
        } catch (IOException e) {
            throw new TourException(503, "STORAGE_UNAVAILABLE", "File storage is unavailable");
        }
    }

    private byte[] load(String key) {
        try {
            return Files.readAllBytes(baseDir.resolve(key));
        } catch (IOException e) {
            throw new TourException(404, "FILE_NOT_AVAILABLE", "The file is not available");
        }
    }
}
