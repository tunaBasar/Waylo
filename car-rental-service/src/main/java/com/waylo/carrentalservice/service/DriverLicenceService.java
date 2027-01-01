package com.waylo.carrentalservice.service;

import com.waylo.carrentalservice.config.CarSettings;
import com.waylo.carrentalservice.domain.DriverLicence;
import com.waylo.carrentalservice.domain.LicenceStatus;
import com.waylo.carrentalservice.dto.LicenceDtos.AdminLicenceResponse;
import com.waylo.carrentalservice.dto.LicenceDtos.LicenceResponse;
import com.waylo.carrentalservice.exception.ApiException;
import com.waylo.carrentalservice.exception.ConflictException;
import com.waylo.carrentalservice.repository.DriverLicenceRepository;
import com.waylo.carrentalservice.rules.DocumentFiles;
import com.waylo.carrentalservice.rules.LicenceRules;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Customer driving licence upload and admin review (DRIVER-LICENCE-CONTRACT.md section 1). */
@Service
public class DriverLicenceService {

    private final DriverLicenceRepository licences;
    private final Clock clock;
    private final Path baseDir;
    private final com.waylo.carrentalservice.event.OutboxWriter outbox;
    private final LicenceWaitService waits;

    public DriverLicenceService(DriverLicenceRepository licences, Clock clock,
                                @Value("${waylo.car.documents-dir:/data/car-documents}") String baseDir,
                                com.waylo.carrentalservice.event.OutboxWriter outbox, LicenceWaitService waits) {
        this.outbox = outbox;
        this.waits = waits;
        this.licences = licences;
        this.clock = clock;
        this.baseDir = Path.of(baseDir).resolve("driver-licences");
    }

    @Transactional(readOnly = true)
    /** The caller's licence, or null when none is uploaded (200 with empty data: no 404 noise on every cart and car page). */
    public LicenceResponse mine(UUID userId) {
        return licences.findByUserId(userId).filter(l -> userId.equals(l.userId))
                .map(l -> withWaiting(LicenceResponse.of(l), userId)).orElse(null);
    }

    /** DECISIONS-3112 2.2: how many rentals wait for this licence and the nearest deadline (warning before delete). */
    private LicenceResponse withWaiting(LicenceResponse r, UUID userId) {
        var waiting = waits.waiting(userId);
        return r.withWaiting(waiting.size(), waiting.isEmpty() ? null : waiting.get(0).licenceDeadlineAt);
    }

    /** Turkish licence (old callers). */
    @Transactional
    public LicenceResponse upload(UUID userId, MultipartFile front, MultipartFile back, String fullName,
                                  String licenceClass, LocalDate birthDate, LocalDate issueDate, LocalDate expiryDate) {
        return upload(userId, front, back, null, fullName, licenceClass, birthDate, issueDate, expiryDate, null);
    }

    /** DECISIONS-3112 2.5: {@code country} blank is TR; {@code extra} (translation or permit) is optional. */
    @Transactional
    public LicenceResponse upload(UUID userId, MultipartFile front, MultipartFile back, MultipartFile extra, String fullName,
                                  String licenceClass, LocalDate birthDate, LocalDate issueDate, LocalDate expiryDate,
                                  String country) {
        String c = LicenceRules.country(country);
        LicenceRules.validateUpload(c, fullName, licenceClass, birthDate, issueDate, expiryDate,
                LocalDate.now(clock.withZone(CarSettings.ZONE)));
        byte[] frontBytes = read(front);
        byte[] backBytes = read(back);
        String frontType = imageType(frontBytes);
        String backType = imageType(backBytes);
        byte[] extraBytes = extra == null || extra.isEmpty() ? null : read(extra);
        String extraType = extraBytes == null ? null : imageType(extraBytes);

        DriverLicence l = licences.findByUserId(userId).orElse(null);
        List<String> oldKeys = new ArrayList<>();
        if (l == null) {
            l = new DriverLicence();
            l.id = UUID.randomUUID();
            l.userId = userId;
        } else {
            oldKeys.add(l.frontStorageKey);
            oldKeys.add(l.backStorageKey);
            oldKeys.add(l.extraStorageKey);
        }
        l.country = c;
        l.extraStorageKey = extraBytes == null ? null : write(extraBytes);
        l.extraContentType = extraType;
        l.fullName = fullName.trim();
        l.licenceClass = licenceClass;
        l.birthDate = birthDate;
        l.issueDate = issueDate;
        l.expiryDate = expiryDate;
        l.frontStorageKey = write(frontBytes);
        l.frontContentType = frontType;
        l.backStorageKey = write(backBytes);
        l.backContentType = backType;
        l.status = LicenceStatus.PENDING;
        l.rejectReason = null;
        l.reviewedBy = null;
        l.reviewedAt = null;
        l.submittedAt = clock.instant();
        DriverLicence saved = licences.save(l);
        oldKeys.forEach(this::deleteQuietly);
        return withWaiting(LicenceResponse.of(saved), userId);
    }

    @Transactional(readOnly = true)
    public DocumentService.StoredFile ownFile(UUID userId, String side) {
        return file(own(userId), side);
    }

    @Transactional
    public void delete(UUID userId) {
        DriverLicence l = own(userId);
        licences.delete(l);
        deleteQuietly(l.frontStorageKey);
        deleteQuietly(l.backStorageKey);
        deleteQuietly(l.extraStorageKey);
    }

    /** D144 2: a closed account (USER_DELETED): the licence row and its photos go; a second call finds nothing. Idempotent. */
    @Transactional
    public boolean deleteForClosedAccount(UUID userId) {
        return licences.findByUserId(userId).map(l -> {
            licences.delete(l);
            deleteQuietly(l.frontStorageKey);
            deleteQuietly(l.backStorageKey);
            deleteQuietly(l.extraStorageKey);
            return true;
        }).orElse(false);
    }

    // ---- admin ----

    @Transactional(readOnly = true)
    public List<AdminLicenceResponse> adminList(LicenceStatus status) {
        return adminList(status, null);
    }

    /**
     * DECISIONS-3112 2.4 and 2.5: {@code country} TR, FOREIGN or an ISO code filters; each row carries the nearest
     * deadline of a rental waiting for it, and the PENDING list is sorted by that deadline (none last, then oldest upload).
     */
    @Transactional(readOnly = true)
    public List<AdminLicenceResponse> adminList(LicenceStatus status, String country) {
        List<DriverLicence> raw = status == null ? licences.findAllByOrderBySubmittedAtDesc()
                : licences.findByStatusOrderBySubmittedAt(status);
        String filter = country == null || country.isBlank() ? null : country.trim().toUpperCase(java.util.Locale.ROOT);
        List<DriverLicence> kept = raw.stream()
                .filter(l -> filter == null || ("FOREIGN".equals(filter) ? !LicenceRules.TR.equals(l.country) : filter.equals(l.country))).toList();
        // the waiting rentals of all listed customers in one query (it was one query per licence)
        var waiting = waits.waitingOf(kept.stream().map(l -> l.userId).collect(java.util.stream.Collectors.toSet()));
        List<AdminLicenceResponse> out = new ArrayList<>();
        for (DriverLicence l : kept) {
            var w = waiting.get(l.userId);
            out.add(AdminLicenceResponse.of(l).withWaiting(w == null ? 0 : w.count(), w == null ? null : w.nearestDeadline()));
        }
        if (status == LicenceStatus.PENDING) {
            out.sort(java.util.Comparator.comparing(AdminLicenceResponse::nearestDeadline,
                    java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder())));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public DocumentService.StoredFile adminFile(UUID id, String side) {
        return file(byId(id), side);
    }

    @Transactional
    public AdminLicenceResponse approve(UUID adminId, UUID id) {
        return approve(adminId, id, null);
    }

    /**
     * DECISIONS-3112 2.5: a foreign licence sent as OTHER needs {@code licenceClass} B or BE (400 LICENCE_CLASS_REQUIRED).
     * 2.2: rentals waiting for this licence are checked again with the approved data in the same transaction.
     */
    @Transactional
    public AdminLicenceResponse approve(UUID adminId, UUID id, String licenceClass) {
        DriverLicence l = reviewable(id, LicenceStatus.APPROVED);
        if (licenceClass != null && !licenceClass.isBlank()) {
            if (!LicenceRules.CLASSES.contains(licenceClass)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "licenceClass must be B or BE");
            }
            l.licenceClass = licenceClass;
        }
        if (LicenceRules.OTHER.equals(l.licenceClass)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "LICENCE_CLASS_REQUIRED", "Choose class B or BE to approve");
        }
        l.status = LicenceStatus.APPROVED;
        l.rejectReason = null;
        stamp(l, adminId);
        AdminLicenceResponse r = AdminLicenceResponse.of(licences.save(l));
        decided(l, "APPROVED", null, null);
        waits.onApproved(l);
        return r;
    }

    @Transactional
    public AdminLicenceResponse reject(UUID adminId, UUID id, String reason) {
        String trimmed = reason == null ? "" : reason.trim();
        if (trimmed.length() < 3 || trimmed.length() > 500) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "reason must be 3 to 500 characters");
        }
        DriverLicence l = reviewable(id, LicenceStatus.REJECTED);
        l.status = LicenceStatus.REJECTED;
        l.rejectReason = trimmed;
        stamp(l, adminId);
        AdminLicenceResponse r = AdminLicenceResponse.of(licences.save(l));
        var waiting = waits.waiting(l.userId);
        decided(l, "REJECTED", trimmed, waiting.isEmpty() ? null : waiting.get(0).licenceDeadlineAt);
        return r;
    }

    /** PERSONA-FIXES 6.1: the customer's app list and mail, written in this decision's transaction (no licence data). */
    private void decided(DriverLicence l, String decision, String reason, java.time.Instant deadline) {
        com.waylo.carrentalservice.event.LicenceDecidedEvent e =
                new com.waylo.carrentalservice.event.LicenceDecidedEvent(l.userId, decision, reason);
        e.setDeadline(deadline);
        outbox.write("USER", l.userId.toString(), com.waylo.carrentalservice.event.PartnerDecisionEvent.TOPIC, l.userId.toString(), e);
    }

    private DriverLicence reviewable(UUID id, LicenceStatus target) {
        DriverLicence l = byId(id);
        if (l.status == target) {
            throw new ConflictException("DRIVER_LICENCE_ALREADY_REVIEWED", "Driving licence was already reviewed");
        }
        return l;
    }

    private void stamp(DriverLicence l, UUID adminId) {
        l.reviewedBy = adminId;
        l.reviewedAt = clock.instant();
    }

    private DriverLicence own(UUID userId) {
        return licences.findByUserId(userId).orElseThrow(DriverLicenceService::notFound);
    }

    private DriverLicence byId(UUID id) {
        return licences.findById(id).orElseThrow(DriverLicenceService::notFound);
    }

    private static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "DRIVER_LICENCE_NOT_FOUND", "Driving licence not found");
    }

    private DocumentService.StoredFile file(DriverLicence l, String side) {
        String key;
        String type;
        if ("front".equals(side)) {
            key = l.frontStorageKey;
            type = l.frontContentType;
        } else if ("back".equals(side)) {
            key = l.backStorageKey;
            type = l.backContentType;
        } else if ("extra".equals(side) && l.extraStorageKey != null) {
            key = l.extraStorageKey;
            type = l.extraContentType;
        } else if ("extra".equals(side)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "DRIVER_LICENCE_NOT_FOUND", "Driving licence file is not available");
        } else {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "side must be front, back or extra");
        }
        try {
            String ext = "image/png".equals(type) ? ".png" : ".jpg";
            return new DocumentService.StoredFile(Files.readAllBytes(baseDir.resolve(key)), type, "ehliyet-" + side + ext);
        } catch (IOException ex) {
            throw new ApiException(HttpStatus.NOT_FOUND, "DRIVER_LICENCE_NOT_FOUND", "Driving licence file is not available");
        }
    }

    private static byte[] read(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", "Uploaded file is empty");
        }
        if (file.getSize() > DocumentFiles.MAX_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "FILE_TOO_LARGE", "File exceeds the 10 MB limit");
        }
        try {
            return file.getBytes();
        } catch (IOException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "UNREADABLE_FILE", "Uploaded file could not be read");
        }
    }

    private static String imageType(byte[] content) {
        String type = DocumentFiles.detectContentType(content);
        if (!"image/jpeg".equals(type) && !"image/png".equals(type)) {
            throw new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "UNSUPPORTED_FILE_TYPE",
                    "Only JPEG and PNG images are accepted");
        }
        return type;
    }

    private String write(byte[] content) {
        String key = UUID.randomUUID().toString();
        try {
            Files.createDirectories(baseDir);
            Files.write(baseDir.resolve(key), content);
        } catch (IOException ex) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "STORAGE_UNAVAILABLE", "Document storage is unavailable");
        }
        return key;
    }

    private void deleteQuietly(String key) {
        if (key == null) return;
        try {
            Files.deleteIfExists(baseDir.resolve(key));
        } catch (IOException ignored) {
            // orphan file only; never log file content or keys of personal documents
        }
    }
}
